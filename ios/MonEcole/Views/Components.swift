import Charts
import QuickLook
import SwiftUI
import UIKit

// MARK: - Couleurs

extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        var v: UInt64 = 0
        Scanner(string: s).scanHexInt64(&v)
        if s.count == 3 {
            self.init(red: Double((v >> 8) & 0xF) / 15, green: Double((v >> 4) & 0xF) / 15, blue: Double(v & 0xF) / 15)
        } else {
            self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
        }
    }

    static func subject(_ hex: String) -> Color { hex.isEmpty ? .accentColor : Color(hex: hex) }
}

/// Niveau d'une note sur 20 : la couleur accompagne toujours la valeur, jamais seule.
enum Tier {
    case top, good, mid, low, none

    init(_ v: Double?) {
        guard let v else { self = .none; return }
        self = v >= 16 ? .top : v >= 13 ? .good : v >= 10 ? .mid : .low
    }

    var color: Color {
        switch self {
        case .top: return .green
        case .good: return .blue
        case .mid: return .orange
        case .low: return .red
        case .none: return .secondary
        }
    }
}

// MARK: - Petits composants

struct GradeChip: View {
    let value: String
    var sur: String? = nil
    let on20: Double?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 1) {
            Text(value).font(.body.weight(.bold)).monospacedDigit()
            if let sur, sur != "20" || on20 == nil { Text("/\(sur)").font(.caption2.weight(.semibold)).opacity(0.7) }
        }
        .foregroundStyle(Tier(on20).color)
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .frame(minWidth: 58)
        .background(Tier(on20).color.opacity(0.13), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

struct KidAvatar: View {
    let name: String
    let color: Color
    var size: CGFloat = 28

    var body: some View {
        Text(String(name.prefix(1)))
            .font(.system(size: size * 0.45, weight: .bold, design: .rounded))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(color, in: Circle())
    }
}

struct SenderAvatar: View {
    let name: String
    var size: CGFloat = 40

    private var initials: String {
        let parts = name.replacingOccurrences(of: ".", with: " ").split(separator: " ").filter { $0.count > 1 || $0.first?.isUppercase == true }
        let letters = parts.prefix(2).compactMap { $0.first }.map(String.init)
        return letters.joined().uppercased()
    }

    private var color: Color {
        let palette: [Color] = [.pink, .orange, .teal, .indigo, .mint, .purple, .cyan, .brown]
        let h = name.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xFFFF }
        return palette[h % palette.count]
    }

    var body: some View {
        Text(initials.isEmpty ? "?" : initials)
            .font(.system(size: size * 0.38, weight: .semibold, design: .rounded))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background(color.opacity(0.16), in: Circle())
    }
}

/// Étiquette « Léo », « Famille »…
struct BoxTag: View {
    let label: String
    let color: Color

    var body: some View {
        HStack(spacing: 4) {
            Circle().fill(color).frame(width: 7, height: 7)
            Text(label)
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(color)
    }
}

/// Rond à cocher, comme dans Rappels.
struct DoneButton: View {
    let done: Bool
    var busy = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: done ? "checkmark.circle.fill" : "circle")
                .font(.title2)
                .foregroundStyle(done ? Color.green : Color.secondary)
                .contentTransition(.symbolEffect(.replace))
                .opacity(busy ? 0.5 : 1)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.success, trigger: done) { _, new in new }
        .accessibilityLabel(done ? "Fait" : "À faire")
        .accessibilityHint("Touchez deux fois pour changer")
    }
}

struct Card<Content: View>: View {
    var title: String? = nil
    var systemImage: String? = nil
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title {
                HStack {
                    Label(title, systemImage: systemImage ?? "circle")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .textCase(.uppercase)
                    Spacer()
                    if let actionTitle, let action {
                        Button(action: action) {
                            HStack(spacing: 2) {
                                Text(actionTitle)
                                Image(systemName: "chevron.right").font(.caption.weight(.semibold))
                            }
                        }
                        .font(.subheadline.weight(.semibold))
                    }
                }
            }
            content
        }
        .padding(Metrics.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
    }
}

/// Mini-courbe de l'évolution des notes (une couleur, ligne fine, dernier point marqué).
struct Sparkline: View {
    let values: [Double]

    var body: some View {
        let lo = max(0, (values.min() ?? 0) - 2)
        let hi = min(20, (values.max() ?? 20) + 2)
        Chart {
            ForEach(Array(values.enumerated()), id: \.offset) { item in
                LineMark(x: .value("n", item.offset), y: .value("note", item.element))
                    .interpolationMethod(.monotone)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round))
            }
            if let last = values.last {
                PointMark(x: .value("n", values.count - 1), y: .value("note", last)).symbolSize(28)
            }
        }
        .chartXAxis(.hidden)
        .chartYAxis(.hidden)
        .chartYScale(domain: lo ... max(hi, lo + 1))
        .foregroundStyle(Color.accentColor)
        .accessibilityHidden(true)
    }
}

// MARK: - Chargement générique

/// Charge des données à l'affichage (et quand `id` change), avec chargement, erreur et « Réessayer ».
struct Loader<T, Content: View>: View {
    let id: AnyHashable
    let load: () async throws -> T
    @ViewBuilder let content: (T) -> Content

    @State private var value: T?
    @State private var loadedID: AnyHashable?
    @State private var error: String?

    var body: some View {
        Group {
            if let value, loadedID == id {
                content(value)
            } else if let error {
                ContentUnavailableView {
                    Label("Impossible de charger", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(error)
                } actions: {
                    Button("Réessayer") { Task { await run() } }
                        .buttonStyle(.borderedProminent)
                }
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .task(id: id) { await run() }
    }

    private func run() async {
        error = nil
        do {
            let v = try await load()
            value = v
            loadedID = id
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - HTML d'EcoleDirecte

enum HTML {
    /// Retire ce qui pourrait charger du contenu distant ou exécuter du code.
    static func sanitize(_ html: String) -> String {
        var s = html
        for pattern in ["<script[\\s\\S]*?</script>", "<style[\\s\\S]*?</style>", "<iframe[\\s\\S]*?</iframe>", "<(img|link|meta|object|embed|video|audio|source)[^>]*>"] {
            s = s.replacingOccurrences(of: pattern, with: "", options: [.regularExpression, .caseInsensitive])
        }
        return s
    }

    /// Texte enrichi (gras, italique, liens) aux couleurs et tailles du système (mode sombre, taille du texte).
    @MainActor
    static func attributed(_ html: String) -> AttributedString {
        let source = "<meta charset=\"utf-8\">" + sanitize(html)
        guard let ns = try? NSAttributedString(
            data: Data(source.utf8),
            options: [.documentType: NSAttributedString.DocumentType.html, .characterEncoding: String.Encoding.utf8.rawValue],
            documentAttributes: nil
        ) else { return AttributedString(plainText(html)) }

        var out = AttributedString()
        ns.enumerateAttributes(in: NSRange(location: 0, length: ns.length)) { attrs, range, _ in
            var piece = AttributedString(ns.attributedSubstring(from: range).string)
            // Gras / italique relatifs à la police de l'écran (respecte la taille du texte choisie).
            if let f = attrs[.font] as? UIFont {
                let traits = f.fontDescriptor.symbolicTraits
                var intent: InlinePresentationIntent = []
                if traits.contains(.traitBold) { intent.insert(.stronglyEmphasized) }
                if traits.contains(.traitItalic) { intent.insert(.emphasized) }
                if !intent.isEmpty { piece.inlinePresentationIntent = intent }
            }
            if let url = attrs[.link] as? URL {
                piece.link = url
            } else if let str = attrs[.link] as? String, let url = URL(string: str) {
                piece.link = url
            }
            out += piece
        }
        // Pas de lignes vides en trop à la fin.
        while let last = out.characters.last, last.isNewline { out.characters.removeLast() }
        return out
    }

    static func plainText(_ html: String) -> String {
        var s = sanitize(html)
        s = s.replacingOccurrences(of: "<br\\s*/?>|</(p|div|li|h\\d)>", with: "\n", options: [.regularExpression, .caseInsensitive])
        s = s.replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        let entities = ["&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&rsquo;": "’", "&eacute;": "é", "&egrave;": "è", "&agrave;": "à"]
        for (k, v) in entities { s = s.replacingOccurrences(of: k, with: v) }
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

/// Affiche du HTML d'EcoleDirecte comme du texte natif.
struct HTMLText: View {
    let html: String
    @State private var text: AttributedString?

    var body: some View {
        Group {
            if let text { Text(text) } else { Text(HTML.plainText(html)) }
        }
        .textSelection(.enabled)
        .task(id: html) { text = HTML.attributed(html) }
    }
}

/// Surligne les mots cherchés.
func highlighted(_ text: String, terms: [String]) -> AttributedString {
    var a = AttributedString(text)
    guard !terms.isEmpty else { return a }
    for term in terms {
        var searchRange = a.startIndex ..< a.endIndex
        while let r = a[searchRange].range(of: term, options: [.caseInsensitive, .diacriticInsensitive]) {
            a[r].swiftUI.backgroundColor = Color.yellow.opacity(0.45)
            searchRange = r.upperBound ..< a.endIndex
        }
    }
    return a
}

/// Espacements communs à toute l'application (mêmes valeurs que le site sur mobile).
enum Metrics {
    /// Marge de page (gauche / droite).
    static let gutter: CGFloat = 16
    /// Espace entre deux blocs.
    static let gap: CGFloat = 16
    /// Marge intérieure d'une carte.
    static let pad: CGFloat = 16
    /// Marge intérieure d'un élément dans une carte.
    static let inner: CGFloat = 12
    static let radius: CGFloat = 20
    static let innerRadius: CGFloat = 14
}

// MARK: - Fichiers

/// Ligne de fichier : touche → téléchargement puis aperçu (Coup d'œil), d'où l'on peut partager ou enregistrer.
struct FileRow: View {
    @Environment(AppModel.self) private var model
    let file: FileRef
    var subtitle: String? = nil
    var compact = false

    @State private var busy = false
    @State private var preview: URL?

    private var icon: String {
        let ext = URL(fileURLWithPath: file.name).pathExtension.lowercased()
        switch ext {
        case "jpg", "jpeg", "png", "gif", "heic": return "photo"
        case "doc", "docx", "odt", "txt": return "doc.text"
        case "xls", "xlsx", "ods", "csv": return "tablecells"
        case "ppt", "pptx", "odp": return "rectangle.on.rectangle"
        case "zip": return "doc.zipper"
        case "mp3", "m4a", "wav": return "waveform"
        case "mp4", "mov": return "film"
        default: return "doc.richtext"
        }
    }

    var body: some View {
        Button(action: open) {
            HStack(spacing: Metrics.inner) {
                Image(systemName: icon)
                    .font(compact ? .body : .title3)
                    .foregroundStyle(Color.accentColor)
                    .frame(width: compact ? 32 : 40, height: compact ? 32 : 40)
                    .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(file.name).font(.subheadline.weight(.semibold)).foregroundStyle(.primary).multilineTextAlignment(.leading).lineLimit(2)
                    if let sub = [subtitle, file.sizeText].compactMap({ $0 }).joined(separator: " · ").nilIfEmpty {
                        Text(sub).font(.caption).foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 0)
                if busy {
                    ProgressView()
                } else {
                    Image(systemName: "arrow.down.circle").font(.title3).foregroundStyle(Color.accentColor)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(busy)
        .quickLookPreview($preview)
        .accessibilityHint("Télécharge et ouvre le fichier")
    }

    private func open() {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                preview = try await model.api().download(file)
            } catch is CancellationError {
            } catch {
                model.show(Toast(text: "Téléchargement impossible : \(error.localizedDescription)", isError: true))
            }
        }
    }
}

/// Liste de fichiers dans une carte (pièces jointes d'un message, documents d'un devoir…).
struct FileList: View {
    let files: [FileRef]
    var title = "Pièces jointes"

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("\(title) (\(files.count))", systemImage: "paperclip")
                .font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
            ForEach(files) { f in
                FileRow(file: f, compact: true)
                    .padding(10)
                    .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.innerRadius - 2, style: .continuous))
            }
        }
    }
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

/// Sélecteur à pastilles sur une ligne (défile si besoin), avec compteur facultatif.
struct ChipPicker<T: Hashable>: View {
    let options: [(value: T, label: String, count: Int?)]
    @Binding var selection: T

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Array(options.enumerated()), id: \.offset) { _, o in
                    let on = o.value == selection
                    Button { withAnimation(.snappy) { selection = o.value } } label: {
                        HStack(spacing: 6) {
                            Text(o.label)
                            if let c = o.count {
                                Text("\(c)").monospacedDigit().foregroundStyle(on ? Color.white.opacity(0.8) : .secondary)
                            }
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(on ? Color.white : .primary)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(on ? Color.accentColor : Color(.secondarySystemGroupedBackground), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, Metrics.gutter)
        }
        .padding(.horizontal, -Metrics.gutter)
    }
}
