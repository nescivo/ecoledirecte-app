import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            if model.service == nil {
                LoginView()
            } else {
                MainTabs()
            }
        }
        .overlay(alignment: .bottom) { ToastView() }
        .animation(.snappy, value: model.service == nil)
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        // Même navigation que le site sur mobile : quatre onglets principaux, le reste sous « Plus ».
        TabView(selection: $model.tab) {
            NavigationStack { HomeView() }
                .tabItem { Label("Aujourd'hui", systemImage: "house") }
                .tag(AppTab.home)
            if model.moduleOn(.agenda) {
                NavigationStack { AgendaView() }
                    .tabItem { Label("Agenda", systemImage: "calendar") }
                    .tag(AppTab.agenda)
            }
            if model.moduleOn(.devoirs) {
                NavigationStack { DevoirsView() }
                    .tabItem { Label("Devoirs", systemImage: "checklist") }
                    .tag(AppTab.devoirs)
            }
            if model.moduleOn(.messages) {
                NavigationStack { MessagesView() }
                    .tabItem { Label("Messages", systemImage: "envelope") }
                    .tag(AppTab.messages)
            }
            NavigationStack(path: $model.morePath) {
                PlusView()
                    .navigationDestination(for: AppTab.self) { $0.screen.environment(\.inPlusTab, true) }
            }
            .tabItem { Label("Plus", systemImage: "ellipsis.circle") }
            .tag(AppTab.plus)
        }
    }
}

extension AppTab {
    var title: String {
        switch self {
        case .home: return "Aujourd'hui"
        case .agenda: return "Agenda"
        case .devoirs: return "Devoirs"
        case .messages: return "Messages"
        case .plus: return "Plus"
        case .notes: return "Notes"
        case .vie: return "Vie scolaire"
        case .documents: return "Documents"
        case .ressources: return "Ressources"
        }
    }

    var icon: String {
        switch self {
        case .home: return "house"
        case .agenda: return "calendar"
        case .devoirs: return "checklist"
        case .messages: return "envelope"
        case .plus: return "ellipsis.circle"
        case .notes: return "chart.bar"
        case .vie: return "flag"
        case .documents: return "doc.text"
        case .ressources: return "square.grid.2x2"
        }
    }

    var subtitle: String {
        switch self {
        case .notes: return "Moyennes, évaluations et évolution"
        case .vie: return "Absences, retards, sanctions et encouragements"
        case .documents: return "Bulletins, certificats et factures"
        case .ressources: return "Cantine, formulaires, manuels et cloud"
        default: return ""
        }
    }

    /// Code du module EcoleDirecte correspondant (nil = toujours affiché).
    var module: String? {
        switch self {
        case .agenda: return "EDT"
        case .devoirs: return "CAHIER_DE_TEXTES"
        case .messages: return "MESSAGERIE"
        case .notes: return "NOTES"
        case .vie: return "VIE_SCOLAIRE"
        default: return nil
        }
    }

    @ViewBuilder
    var screen: some View {
        switch self {
        case .notes: NotesView()
        case .vie: VieScolaireView()
        case .documents: DocumentsView()
        case .ressources: RessourcesView()
        case .agenda: AgendaView()
        case .devoirs: DevoirsView()
        case .messages: MessagesView()
        case .home, .plus: HomeView()
        }
    }
}

extension AppModel {
    /// Faux seulement si EcoleDirecte indique que le module est fermé.
    func moduleOn(_ t: AppTab) -> Bool {
        guard let code = t.module else { return true }
        return account?.moduleEnabled(code, eleveId: student?.id) ?? true
    }
}

/// Onglet « Plus » : autres rubriques, compte et déconnexion.
struct PlusView: View {
    @Environment(AppModel.self) private var model
    @State private var confirmLogout = false

    var body: some View {
        List {
            Section {
                ForEach(AppTab.more.filter(model.moduleOn), id: \.self) { t in
                    NavigationLink(value: t) {
                        HStack(spacing: Metrics.inner) {
                            Image(systemName: t.icon)
                                .font(.body.weight(.semibold))
                                .foregroundStyle(Color.accentColor)
                                .frame(width: 36, height: 36)
                                .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(t.title).font(.body.weight(.semibold))
                                Text(t.subtitle).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                }
            }

            if let a = model.account {
                Section("Compte") {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(a.prenom) \(a.nom)").font(.body.weight(.semibold))
                        Text([a.isParent ? "Compte parent" : "Compte élève", a.etablissement, model.isDemo ? "démonstration" : nil].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    Button { model.refresh() } label: { Label("Actualiser", systemImage: "arrow.clockwise") }
                    Button(role: .destructive) { confirmLogout = true } label: { Label("Se déconnecter", systemImage: "rectangle.portrait.and.arrow.right") }
                }
            }
        }
        .navigationTitle("Plus")
        .confirmationDialog("Se déconnecter ?", isPresented: $confirmLogout, titleVisibility: .visible) {
            Button("Se déconnecter", role: .destructive) { model.logout() }
        }
    }
}

/// Barre du haut commune : compte (à gauche) et enfant affiché (à droite, sauf messagerie).
private struct InPlusTabKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
    /// Rubrique ouverte depuis « Plus » : le bouton retour remplace le menu du compte.
    var inPlusTab: Bool {
        get { self[InPlusTabKey.self] }
        set { self[InPlusTabKey.self] = newValue }
    }
}

struct SchoolToolbar: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.inPlusTab) private var inPlusTab
    var showChild = true
    @State private var confirmLogout = false

    func body(content: Content) -> some View {
        content
            .toolbar {
                if !inPlusTab {
                    ToolbarItem(placement: .topBarLeading) {
                        Menu {
                            if let a = model.account {
                                Section("\(a.prenom) \(a.nom)\(model.isDemo ? " · démo" : "")") {
                                    if let e = a.etablissement { Text(e) }
                                }
                            }
                            Button { model.refresh() } label: { Label("Actualiser", systemImage: "arrow.clockwise") }
                            Button(role: .destructive) { confirmLogout = true } label: { Label("Se déconnecter", systemImage: "rectangle.portrait.and.arrow.right") }
                        } label: {
                            Image(systemName: "person.crop.circle")
                        }
                        .accessibilityLabel("Compte")
                    }
                }
                if showChild, let s = model.student {
                    ToolbarItem(placement: .topBarTrailing) { ChildMenu(current: s) }
                }
            }
            .confirmationDialog("Se déconnecter ?", isPresented: $confirmLogout, titleVisibility: .visible) {
                Button("Se déconnecter", role: .destructive) { model.logout() }
            }
    }
}

extension View {
    func schoolToolbar(showChild: Bool = true) -> some View { modifier(SchoolToolbar(showChild: showChild)) }
}

/// Choix de l'enfant (affiché même s'il n'y en a qu'un).
struct ChildMenu: View {
    @Environment(AppModel.self) private var model
    let current: Student

    private var label: some View {
        HStack(spacing: 6) {
            KidAvatar(name: current.prenom, color: model.kidColor(current.id), size: 24)
            Text(current.prenom).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
            if let c = current.classe { Text(c).font(.caption).foregroundStyle(.secondary) }
            if model.students.count > 1 { Image(systemName: "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(.secondary) }
        }
        .padding(.leading, 3)
        .padding(.trailing, 10)
        .padding(.vertical, 3)
        .background(model.kidColor(current.id).opacity(0.12), in: Capsule())
    }

    var body: some View {
        if model.students.count > 1 {
            Menu {
                Picker("Enfant", selection: Binding(get: { current.id }, set: { model.select($0) })) {
                    ForEach(model.students) { s in
                        Text("\(s.prenom)\(s.classe.map { " · \($0)" } ?? "")").tag(s.id)
                    }
                }
            } label: { label }
            .accessibilityLabel("Enfant affiché : \(current.prenom)")
        } else {
            label
        }
    }
}

struct ToastView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if let t = model.toast {
            HStack(spacing: 12) {
                Image(systemName: t.isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                    .foregroundStyle(t.isError ? .red : .green)
                Text(t.text).font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
                if let title = t.actionTitle, let action = t.action {
                    Button(title) {
                        action()
                        model.toast = nil
                    }
                    .font(.subheadline.weight(.bold))
                }
            }
            .padding(.horizontal, Metrics.gutter)
            .padding(.vertical, Metrics.inner)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .shadow(color: .black.opacity(0.15), radius: 16, y: 6)
            .padding(.horizontal, Metrics.gutter)
            .padding(.bottom, 60)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .id(t.id)
        }
    }
}
