import SwiftUI

enum AppTab: Hashable {
    case home, agenda, devoirs, messages, plus
    /// Rubriques de l'onglet « Plus ».
    case notes, vie, documents, ressources

    static let more: [AppTab] = [.notes, .vie, .documents, .ressources]
}

struct Toast: Identifiable, Equatable {
    let id = UUID()
    let text: String
    var isError = false
    var actionTitle: String?
    var action: (() -> Void)?

    static func == (a: Toast, b: Toast) -> Bool { a.id == b.id }
}

@MainActor
@Observable
final class AppModel {
    private(set) var service: (any SchoolService)?
    var notice: String?
    var tab: AppTab = .home
    /// Rubrique ouverte dans l'onglet « Plus ».
    var morePath = NavigationPath()

    /// Ouvre un onglet ou une rubrique de « Plus ».
    func open(_ t: AppTab) {
        if AppTab.more.contains(t) {
            tab = .plus
            morePath = NavigationPath([t])
        } else {
            tab = t
        }
    }
    var toast: Toast?
    /// Change à chaque « Actualiser » : les écrans rechargent leurs données.
    private(set) var refreshID = UUID()

    private(set) var selectedStudentId: Int? = nil

    func select(_ id: Int) {
        selectedStudentId = id
        UserDefaults.standard.set(id, forKey: "selectedStudent")
    }

    /// Devoirs cochés pendant la session (prioritaires sur les données reçues).
    private(set) var homeworkOverrides: [Int: Bool] = [:]
    private(set) var homeworkPending = Set<Int>()

    init() {
        if let c = EDClient.restore() { attach(c) }
    }

    /// Source de données courante (erreur silencieuse si on vient de se déconnecter).
    func api() throws -> any SchoolService {
        guard let service else { throw CancellationError() }
        return service
    }

    var account: Account? { service?.account }
    var students: [Student] { account?.students ?? [] }
    var student: Student? { students.first { $0.id == selectedStudentId } ?? students.first }
    var isDemo: Bool { service?.isDemo ?? false }

    func attach(_ s: any SchoolService) {
        s.onExpired = { [weak self] in self?.logout(message: "La session EcoleDirecte a expiré. Veuillez vous reconnecter.") }
        service = s
        notice = nil
        homeworkOverrides = [:]
        let saved = UserDefaults.standard.integer(forKey: "selectedStudent")
        selectedStudentId = s.account?.students.first { $0.id == saved }?.id ?? s.account?.students.first?.id
        if isLocalOnly { homeworkOverrides = loadLocal() }
    }

    func logout(message: String? = nil) {
        service?.forgetSession()
        service = nil
        notice = message
        tab = .home
        morePath = NavigationPath()
        toast = nil
    }

    func refresh() {
        service?.clearCache()
        refreshID = UUID()
    }

    func show(_ t: Toast) {
        toast = t
        let id = t.id
        Task {
            try? await Task.sleep(for: .seconds(t.action == nil ? 3 : 5))
            if self.toast?.id == id { self.toast = nil }
        }
    }

    // MARK: Couleurs des enfants

    static let kidColors = ["#5652f0", "#e0457b", "#0d9488", "#d97706"]

    func kidColor(_ eleveId: Int?) -> Color {
        guard let i = students.firstIndex(where: { $0.id == eleveId }) else { return .secondary }
        return Color(hex: Self.kidColors[i % Self.kidColors.count])
    }

    /// Libellé et couleur d'une boîte de réception (« Famille », « Léo »…).
    func boxInfo(_ key: String, in boxes: [Mailbox]) -> (label: String, color: Color) {
        guard let b = boxes.first(where: { $0.key == key }) else { return ("", .secondary) }
        if b.kind == .famille { return ("Famille", Color.gray) }
        return (b.label, kidColor(b.eleveId))
    }

    // MARK: Devoirs faits

    // Si EcoleDirecte refuse de cocher (cas possible des comptes parents), les coches restent sur l'iPhone.
    private var localOnlyKey: String { "hw-local-only-\(account?.id ?? 0)" }
    private var localKey: String { "hw-local-\(account?.id ?? 0)" }
    private var isLocalOnly: Bool { !isDemo && UserDefaults.standard.bool(forKey: localOnlyKey) }

    private func loadLocal() -> [Int: Bool] {
        let raw = UserDefaults.standard.dictionary(forKey: localKey) as? [String: Bool] ?? [:]
        return Dictionary(uniqueKeysWithValues: raw.compactMap { k, v in Int(k).map { ($0, v) } })
    }

    private func saveLocal(_ id: Int, _ fait: Bool) {
        var raw = UserDefaults.standard.dictionary(forKey: localKey) as? [String: Bool] ?? [:]
        raw[String(id)] = fait
        UserDefaults.standard.set(raw, forKey: localKey)
    }

    func isDone(_ d: DevoirResume) -> Bool { homeworkOverrides[d.id] ?? d.effectue }

    func toggle(_ d: DevoirResume, eleveId: Int) {
        let fait = !isDone(d)
        Task { await setDone(d, eleveId: eleveId, fait: fait) }
    }

    func setDone(_ d: DevoirResume, eleveId: Int, fait: Bool, silent: Bool = false) async {
        guard let service else { return }
        homeworkOverrides[d.id] = fait
        let label = fait ? "\(d.matiere) : fait ✓" : "\(d.matiere) : à faire"
        let undo: () -> Void = { [weak self] in Task { await self?.setDone(d, eleveId: eleveId, fait: !fait, silent: true) } }

        if isLocalOnly {
            saveLocal(d.id, fait)
            if !silent { show(Toast(text: label, actionTitle: "Annuler", action: undo)) }
            return
        }
        homeworkPending.insert(d.id)
        defer { homeworkPending.remove(d.id) }
        do {
            try await service.setDevoirFait(eleveId: eleveId, idDevoir: d.id, fait: fait)
            if !silent { show(Toast(text: label, actionTitle: "Annuler", action: undo)) }
        } catch let e as EDError where !e.isTransient {
            // EcoleDirecte refuse l'action pour ce compte : suivi sur l'appareil.
            UserDefaults.standard.set(true, forKey: localOnlyKey)
            saveLocal(d.id, fait)
            show(Toast(text: "EcoleDirecte ne permet pas de cocher depuis ce compte : les coches sont gardées sur cet iPhone.", actionTitle: "Annuler", action: undo))
        } catch {
            homeworkOverrides[d.id] = !fait
            show(Toast(text: "Impossible de mettre à jour : \(error.localizedDescription)", isError: true))
        }
    }
}
