import SwiftUI

struct VieScolaireView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            if let s = model.student {
                Loader(id: [s.id.description, model.refreshID.uuidString]) {
                    let api = try model.api()
                    let vs = try await api.vieScolaire(eleveId: s.id)
                    // Le carnet de correspondance n'existe pas partout : son absence n'empêche pas l'affichage.
                    let carnet = (try? await api.carnet(eleveId: s.id)) ?? []
                    return (vs, carnet)
                } content: { data in
                    VieScolaireContent(data: data.0, carnet: data.1)
                }
                .padding(.horizontal, Metrics.gutter)
                .padding(.bottom, Metrics.gap * 1.5)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Vie scolaire")
        .schoolToolbar()
        .refreshable { model.refresh() }
    }
}

extension VSEvent.Kind {
    var tint: Color {
        switch self {
        case .absence: return .red
        case .retard: return .orange
        case .sanction: return .purple
        case .encouragement: return .green
        }
    }
}

private struct VieScolaireContent: View {
    let data: VieScolaire
    let carnet: [Correspondance]
    @State private var filter: VSEvent.Kind?

    private var kinds: [VSEvent.Kind] { VSEvent.Kind.allCases.filter(data.visible) }

    var body: some View {
        let events = data.events.filter { data.visible($0.kind) }
        let shown = events.filter { filter == nil || $0.kind == filter }
        let toJustify = events.filter { ($0.kind == .absence || $0.kind == .retard) && !$0.justifie }

        VStack(alignment: .leading, spacing: Metrics.gap) {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: Metrics.inner), GridItem(.flexible(), spacing: Metrics.inner)], spacing: Metrics.inner) {
                ForEach(kinds, id: \.self) { k in
                    StatCard(kind: k, count: events.filter { $0.kind == k }.count, selected: filter == k) {
                        withAnimation(.snappy) { filter = filter == k ? nil : k }
                    }
                }
            }

            if !toJustify.isEmpty {
                HStack(alignment: .top, spacing: Metrics.inner) {
                    Image(systemName: "exclamationmark.circle.fill").foregroundStyle(.orange)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(toJustify.count) élément\(toJustify.count > 1 ? "s" : "") à justifier").font(.subheadline.weight(.semibold))
                        Text(data.justificationEnLigne ? "La justification se fait depuis EcoleDirecte." : "Veuillez contacter la vie scolaire de l'établissement.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .padding(Metrics.inner)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous))
            }

            if shown.isEmpty {
                Card {
                    ContentUnavailableView(
                        filter.map { "Aucun\($0 == .absence || $0 == .sanction ? "e" : "") \($0.label.lowercased())" } ?? "Rien à signaler",
                        systemImage: "checkmark.seal",
                        description: Text("Aucun événement enregistré cette année.")
                    )
                }
            } else {
                ForEach(months(shown)) { month in
                    Card(title: month.key, systemImage: "calendar") {
                        VStack(spacing: 0) {
                            ForEach(Array(month.items.enumerated()), id: \.element.id) { i, e in
                                if i > 0 { Divider().padding(.leading, 48) }
                                EventRow(event: e).padding(.vertical, 10)
                            }
                        }
                    }
                }
            }

            if !carnet.isEmpty {
                Card(title: "Carnet de correspondance", systemImage: "book.closed") {
                    VStack(alignment: .leading, spacing: Metrics.inner) {
                        ForEach(carnet) { c in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(c.titre).font(.headline)
                                Text([c.date.map { ED.format($0, "dMMMMyyyy") }, c.auteur.nilIfEmpty].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundStyle(.secondary)
                                if !c.html.isEmpty { HTMLText(html: c.html).font(.subheadline) }
                            }
                        }
                    }
                }
            }
        }
    }

    private struct Month: Identifiable {
        let key: String
        let items: [VSEvent]
        var id: String { key }
    }

    private func months(_ events: [VSEvent]) -> [Month] {
        var order: [String] = []
        var groups: [String: [VSEvent]] = [:]
        for e in events {
            let k = e.date.map { ED.format($0, "MMMMyyyy").capitalizedFirst } ?? "Sans date"
            if groups[k] == nil { order.append(k) }
            groups[k, default: []].append(e)
        }
        return order.map { Month(key: $0, items: groups[$0] ?? []) }
    }
}

private struct StatCard: View {
    let kind: VSEvent.Kind
    let count: Int
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: kind.icon)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(kind.tint)
                    .frame(width: 34, height: 34)
                    .background(kind.tint.opacity(0.14), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                Text("\(count)").font(.system(size: 28, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(.primary)
                Text(count > 1 ? kind.plural : kind.label).font(.subheadline).foregroundStyle(.secondary)
            }
            .padding(Metrics.pad)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous)
                    .strokeBorder(selected ? kind.tint : .clear, lineWidth: 2)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(count) \(count > 1 ? kind.plural : kind.label)")
        .accessibilityHint(selected ? "Touchez pour tout afficher" : "Touchez pour filtrer")
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct EventRow: View {
    let event: VSEvent

    var body: some View {
        let e = event
        HStack(alignment: .top, spacing: Metrics.inner) {
            Image(systemName: e.kind.icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(e.kind.tint)
                .frame(width: 36, height: 36)
                .background(e.kind.tint.opacity(0.14), in: Circle())
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(e.kind == .sanction || e.kind == .encouragement ? e.title : "\(e.kind.label) · \(e.title)")
                        .font(.subheadline.weight(.semibold))
                    Spacer(minLength: 8)
                    if e.kind == .absence || e.kind == .retard {
                        Text(e.justifie ? "Justifié\(e.kind == .absence ? "e" : "")" : "À justifier")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(e.justifie ? .green : .orange)
                            .padding(.horizontal, 7).padding(.vertical, 2)
                            .background((e.justifie ? Color.green : Color.orange).opacity(0.14), in: Capsule())
                    }
                }
                if !e.when.isEmpty { Text(e.when.capitalizedFirst).font(.caption).foregroundStyle(.secondary) }
                ForEach(details(e), id: \.self) { line in
                    Text(line).font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func details(_ e: VSEvent) -> [String] {
        var out: [String] = []
        if !e.motif.isEmpty { out.append("Motif : \(e.motif)") }
        if !e.par.isEmpty { out.append("Par : \(e.par)") }
        if !e.aFaire.isEmpty { out.append("À faire : \(e.aFaire)") }
        if !e.deroulement.isEmpty { out.append("Déroulement : \(e.deroulement)") }
        if !e.commentaire.isEmpty { out.append(e.commentaire) }
        return out
    }
}
