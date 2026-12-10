import SwiftUI

struct RessourcesView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            if let s = model.student {
                let key: [String] = [s.id.description, model.refreshID.uuidString]
                VStack(alignment: .leading, spacing: Metrics.gap) {
                    ResourceBlock(id: key, title: "Menus de la cantine", systemImage: "fork.knife") {
                        try await model.api().menus()
                    } content: { (menus: [MenuSemaine]) in
                        ForEach(menus) { m in
                            ForEach(m.docs) { f in FileRow(file: f, subtitle: "Semaine \(m.semaine)") }
                        }
                    }

                    ResourceBlock(id: key, title: "Formulaires", systemImage: "list.clipboard") {
                        try await model.api().formulaires(eleveId: s.id)
                    } content: { (forms: [Formulaire]) in
                        ForEach(forms) { f in FormRow(form: f) }
                    }

                    ResourceBlock(id: key, title: "Manuels numériques", systemImage: "books.vertical") {
                        try await model.api().manuels(eleveId: s.id)
                    } content: { (list: [Manuel]) in
                        ForEach(list) { m in ManuelRow(manuel: m) }
                    }

                    ResourceBlock(id: key, title: "Espaces de travail", systemImage: "person.3") {
                        try await model.api().espacesTravail(eleveId: s.id)
                    } content: { (list: [EspaceTravail]) in
                        ForEach(list) { e in EspaceRow(espace: e) }
                    }

                    CloudEntry(student: s, key: key)
                }
                .padding(.horizontal, Metrics.gutter)
                .padding(.bottom, Metrics.gap * 1.5)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Ressources")
        .navigationDestination(for: CloudFolder.self) { CloudFolderView(folder: $0) }
        .schoolToolbar()
        .refreshable { model.refresh() }
    }
}

/// Bloc chargé indépendamment ; masqué s'il est vide ou si le module n'est pas ouvert dans l'établissement.
private struct ResourceBlock<T: Collection, Content: View>: View {
    let id: [String]
    let title: String
    let systemImage: String
    let load: () async throws -> T
    @ViewBuilder let content: (T) -> Content

    @State private var value: T?
    @State private var failed = false

    var body: some View {
        Group {
            if let value, !value.isEmpty {
                Card(title: title, systemImage: systemImage) {
                    VStack(alignment: .leading, spacing: Metrics.inner) { content(value) }
                }
            } else if value == nil && !failed {
                Card(title: title, systemImage: systemImage) {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 44)
                }
            }
        }
        .task(id: id) {
            failed = false
            do {
                value = try await load()
            } catch is CancellationError {
            } catch {
                value = nil
                failed = true
            }
        }
    }
}

private struct RowIcon: View {
    let systemImage: String
    var tint: Color = .accentColor

    var body: some View {
        Image(systemName: systemImage)
            .font(.title3)
            .foregroundStyle(tint)
            .frame(width: 40, height: 40)
            .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

private struct FormRow: View {
    let form: Formulaire

    var body: some View {
        HStack(alignment: .top, spacing: Metrics.inner) {
            RowIcon(systemImage: "list.clipboard", tint: form.fini == nil ? .orange : .green)
            VStack(alignment: .leading, spacing: 3) {
                Text(form.titre).font(.subheadline.weight(.semibold))
                if !form.intro.isEmpty { Text(form.intro).font(.footnote).foregroundStyle(.secondary).lineLimit(3) }
                Text(status).font(.caption.weight(.semibold)).foregroundStyle(form.fini == nil ? .orange : .green)
            }
        }
    }

    private var status: String {
        let q = form.questions > 0 ? " · \(form.questions) question\(form.questions > 1 ? "s" : "")" : ""
        if let d = form.fini { return "Complété le \(ED.format(d, "dMMMMyyyy"))\(q)" }
        return "À compléter sur EcoleDirecte\(q)"
    }
}

private struct ManuelRow: View {
    let manuel: Manuel

    var body: some View {
        let row = HStack(spacing: Metrics.inner) {
            AsyncImage(url: manuel.cover) { img in
                img.resizable().scaledToFill()
            } placeholder: {
                RowIcon(systemImage: "book.closed")
            }
            .frame(width: 40, height: 52)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(manuel.libelle).font(.subheadline.weight(.semibold)).foregroundStyle(.primary).multilineTextAlignment(.leading)
                Text([manuel.disciplines.joined(separator: ", "), manuel.editeur].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            if manuel.url != nil { Image(systemName: "arrow.up.right.square").foregroundStyle(Color.accentColor) }
        }
        if let url = manuel.url {
            Link(destination: url) { row }.buttonStyle(.plain)
        } else {
            row
        }
    }
}

private struct EspaceRow: View {
    let espace: EspaceTravail

    var body: some View {
        HStack(alignment: .top, spacing: Metrics.inner) {
            RowIcon(systemImage: "person.3", tint: .teal)
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(espace.titre).font(.subheadline.weight(.semibold))
                    if espace.estMembre {
                        Text("Membre").font(.caption2.weight(.bold)).foregroundStyle(.teal)
                            .padding(.horizontal, 7).padding(.vertical, 2).background(Color.teal.opacity(0.14), in: Capsule())
                    }
                }
                if !espace.resume.isEmpty { Text(espace.resume).font(.footnote).foregroundStyle(.secondary) }
                Text([espace.nbMembres > 0 ? "\(espace.nbMembres) membre\(espace.nbMembres > 1 ? "s" : "")" : "", espace.creePar.isEmpty ? "" : "Créé par \(espace.creePar)"]
                    .filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

// MARK: - Cloud (lecture seule)

private struct CloudEntry: View {
    @Environment(AppModel.self) private var model
    let student: Student
    let key: [String]
    @State private var root: CloudNode?

    var body: some View {
        Group {
            if let root {
                Card(title: "Cloud", systemImage: "icloud") {
                    CloudList(nodes: root.children, eleveId: student.id)
                }
            }
        }
        .task(id: key) {
            root = nil
            // Masqué si le cloud n'est pas ouvert ou s'il est vide.
            if let r = try? await model.api().cloud(eleveId: student.id, folder: nil), !r.children.isEmpty { root = r }
        }
    }
}

private struct CloudList: View {
    let nodes: [CloudNode]
    let eleveId: Int

    var body: some View {
        let sorted = nodes.sorted { ($0.isFolder ? 0 : 1, $0.libelle.lowercased()) < ($1.isFolder ? 0 : 1, $1.libelle.lowercased()) }
        VStack(spacing: 0) {
            ForEach(Array(sorted.enumerated()), id: \.element.id) { i, n in
                if i > 0 { Divider().padding(.leading, 52) }
                Group {
                    if n.isFolder {
                        NavigationLink(value: CloudFolder(id: n.id, title: n.libelle, eleveId: eleveId)) {
                            HStack(spacing: Metrics.inner) {
                                RowIcon(systemImage: "folder.fill")
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(n.libelle).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                                    if let d = n.date { Text("Modifié le \(ED.format(d, "dMMMMyyyy"))").font(.caption).foregroundStyle(.secondary) }
                                }
                                Spacer(minLength: 0)
                                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    } else {
                        FileRow(
                            file: FileRef(fileId: n.id, kind: .cloud, name: n.libelle, size: n.taille),
                            subtitle: n.date.map { ED.format($0, "dMMMMyyyy") }
                        )
                    }
                }
                .padding(.vertical, 10)
            }
        }
    }
}

struct CloudFolder: Hashable {
    let id: String
    let title: String
    let eleveId: Int
}

struct CloudFolderView: View {
    @Environment(AppModel.self) private var model
    let folder: CloudFolder

    var body: some View {
        ScrollView {
            Loader(id: [folder.id, model.refreshID.uuidString]) {
                try await model.api().cloud(eleveId: folder.eleveId, folder: folder.id)
            } content: { node in
                Card {
                    if node.children.isEmpty {
                        ContentUnavailableView("Dossier vide", systemImage: "folder")
                    } else {
                        CloudList(nodes: node.children, eleveId: folder.eleveId)
                    }
                }
            }
            .padding(.horizontal, Metrics.gutter)
            .padding(.vertical, Metrics.gap)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(folder.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}
