import SwiftUI

struct DocumentsView: View {
    @Environment(AppModel.self) private var model
    /// "" = année en cours, sinon "2025-2026".
    @State private var archive = ""

    /// "" (année en cours) puis les deux années précédentes.
    private var years: [String] {
        let y = Int(ED.schoolYear().prefix(4)) ?? 2026
        return [""] + (1 ... 2).map { "\(y - $0)-\(y - $0 + 1)" }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Metrics.gap) {
                Picker("Année", selection: $archive) {
                    ForEach(years, id: \.self) { Text($0.isEmpty ? ED.schoolYear() : $0).tag($0) }
                }
                .pickerStyle(.segmented)

                Loader(id: [archive, model.refreshID.uuidString]) {
                    try await model.api().documents(archive: archive)
                } content: { data in
                    DocumentsContent(data: data, archive: archive)
                }
            }
            .padding(.horizontal, Metrics.gutter)
            .padding(.bottom, Metrics.gap * 1.5)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Documents")
        .schoolToolbar()
        .refreshable { model.refresh() }
    }
}

private struct DocumentsContent: View {
    @Environment(AppModel.self) private var model
    let data: DocumentsData
    let archive: String
    @State private var category: DocCategory?

    var body: some View {
        // Pour un parent : documents de l'enfant affiché, plus ceux de la famille.
        let sid = model.account?.isParent == true ? model.student?.id : nil
        let filtered = data.mapValues { $0.filter { d in sid == nil || d.idEleve == nil || d.idEleve == sid } }
        let cats = DocCategory.allCases.filter { !(filtered[$0] ?? []).isEmpty }
        let current = category.flatMap { cats.contains($0) ? $0 : nil } ?? cats.first

        VStack(alignment: .leading, spacing: Metrics.gap) {
            if let current {
                ChipPicker(
                    options: cats.map { (value: $0, label: $0.label, count: filtered[$0]?.count) },
                    selection: Binding(get: { current }, set: { category = $0 })
                )
                let docs = (filtered[current] ?? []).sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
                Card {
                    VStack(spacing: 0) {
                        ForEach(Array(docs.enumerated()), id: \.element.id) { i, d in
                            if i > 0 { Divider().padding(.leading, 52) }
                            VStack(alignment: .leading, spacing: 6) {
                                FileRow(
                                    file: FileRef(fileId: String(d.id), name: d.libelle, archive: archive.isEmpty ? nil : archive),
                                    subtitle: subtitle(d)
                                )
                                if d.signatureDemandee {
                                    Label("Signature demandée — à signer sur EcoleDirecte", systemImage: "signature")
                                        .font(.caption.weight(.semibold)).foregroundStyle(.orange)
                                        .padding(.leading, 52)
                                }
                            }
                            .padding(.vertical, 10)
                        }
                    }
                }
            } else {
                Card {
                    ContentUnavailableView("Aucun document", systemImage: "doc", description: Text("Aucun document n'est disponible pour cette année."))
                }
            }
        }
    }

    private func subtitle(_ d: EDDocument) -> String? {
        var parts: [String] = []
        if let date = d.date { parts.append(ED.format(date, "dMMMMyyyy")) }
        if model.account?.isParent == true, model.students.count > 1, let id = d.idEleve,
           let s = model.students.first(where: { $0.id == id }) {
            parts.append(s.prenom)
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}
