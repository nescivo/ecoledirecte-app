import SwiftUI

struct NotesView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            if let s = model.student {
                Loader(id: [s.id.description, model.refreshID.uuidString]) {
                    try await model.api().notes(eleveId: s.id)
                } content: { data in
                    NotesContent(data: data)
                }
            }
        }
        .navigationTitle("Notes")
        .schoolToolbar()
    }
}

private struct SubjectSummary: Identifiable, Hashable {
    let code: String
    let nom: String
    let moyenne: Double?
    let notes: [Note]
    var id: String { code }
}

private struct NotesContent: View {
    @Environment(AppModel.self) private var model
    let data: NotesData
    @State private var periodeId: String?
    @State private var sortByAverage = false

    private var periodes: [Periode] { data.periodes.filter { !$0.annuel } }
    private var periode: Periode? { periodes.first { $0.id == periodeId } ?? data.currentPeriode() }

    private func subjects(_ p: Periode?) -> [SubjectSummary] {
        let notes = data.notes.filter { $0.codePeriode == p?.id }
        var byCode: [String: [Note]] = [:]
        for n in notes { byCode[n.codeMatiere, default: []].append(n) }
        var list: [SubjectSummary] = (p?.disciplines ?? []).map { d in
            SubjectSummary(code: d.code, nom: d.nom, moyenne: d.moyenne ?? NotesData.moyenne(byCode[d.code] ?? []), notes: byCode[d.code] ?? [])
        }
        // Matières notées absentes du bulletin de la période.
        for (code, ns) in byCode where !list.contains(where: { $0.code == code }) {
            list.append(SubjectSummary(code: code, nom: ns.first?.matiere ?? code, moyenne: NotesData.moyenne(ns), notes: ns))
        }
        list = list.filter { !$0.notes.isEmpty || $0.moyenne != nil }
        return sortByAverage
            ? list.sorted { ($0.moyenne ?? -1) > ($1.moyenne ?? -1) }
            : list.sorted { $0.nom.localizedCompare($1.nom) == .orderedAscending }
    }

    var body: some View {
        let p = periode
        let subs = subjects(p)
        let inP = data.notes.filter { $0.codePeriode == p?.id }
        let avg = p?.moyenneGenerale ?? NotesData.moyenne(inP)
        List {
            if periodes.count > 1 {
                Section {
                    Picker("Période", selection: Binding(get: { p?.id ?? "" }, set: { periodeId = $0 })) {
                        ForEach(periodes) { Text(short($0.nom)).tag($0.id) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
            }

            Section {
                HStack(spacing: 20) {
                    Gauge(value: min(max(avg ?? 0, 0), 20), in: 0 ... 20) {
                        Text("Moyenne")
                    } currentValueLabel: {
                        Text(ED.avg(avg)).font(.title3.bold()).monospacedDigit()
                    }
                    .gaugeStyle(.accessoryCircularCapacity)
                    .tint(Tier(avg).color)
                    .scaleEffect(1.5)
                    .frame(width: 90, height: 90)

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Moyenne générale").font(.headline)
                        Text("\(inP.count) notes · \(subs.count) matières").font(.subheadline).foregroundStyle(.secondary)
                        if let best = subs.max(by: { ($0.moyenne ?? -1) < ($1.moyenne ?? -1) }), let m = best.moyenne {
                            Text("Meilleure : \(best.nom) (\(ED.avg(m)))").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
                .padding(.vertical, 6)
            }

            Section {
                if subs.isEmpty {
                    Text("Pas encore de notes pour cette période.").foregroundStyle(.secondary)
                }
                ForEach(subs) { s in
                    NavigationLink(value: s) { SubjectRow(subject: s) }
                }
            } header: {
                HStack {
                    Text("Par matière")
                    Spacer()
                    Menu {
                        Picker("Trier", selection: $sortByAverage) {
                            Text("Ordre alphabétique").tag(false)
                            Text("Meilleure moyenne d'abord").tag(true)
                        }
                    } label: {
                        Label(sortByAverage ? "Moyenne" : "A → Z", systemImage: "arrow.up.arrow.down").font(.caption.weight(.semibold))
                    }
                    .textCase(nil)
                }
            }
        }
        .navigationDestination(for: SubjectSummary.self) { SubjectDetail(subject: $0) }
    }

    private func short(_ nom: String) -> String {
        nom.replacingOccurrences(of: "trimestre", with: "trim.").replacingOccurrences(of: "semestre", with: "sem.")
    }
}

private struct SubjectRow: View {
    let subject: SubjectSummary

    var body: some View {
        let sorted = subject.notes.sorted { ($0.date ?? .distantPast) < ($1.date ?? .distantPast) }
        let values = sorted.compactMap { $0.nonSignificatif ? nil : $0.on20 }
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(subject.nom).font(.body.weight(.semibold)).lineLimit(1)
                    if subject.notes.contains(where: \.isRecent) { Circle().fill(Color.accentColor).frame(width: 7, height: 7) }
                }
                Text("\(subject.notes.count) note\(subject.notes.count > 1 ? "s" : "")").font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            if values.count >= 2 { Sparkline(values: values).frame(width: 64, height: 26) }
            GradeChip(value: ED.avg(subject.moyenne), on20: subject.moyenne)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

private struct SubjectDetail: View {
    let subject: SubjectSummary

    var body: some View {
        let notes = subject.notes.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
        List {
            Section {
                HStack {
                    VStack(alignment: .leading) {
                        Text("Moyenne").font(.subheadline).foregroundStyle(.secondary)
                        Text(ED.avg(subject.moyenne)).font(.system(size: 34, weight: .bold, design: .rounded)).foregroundStyle(Tier(subject.moyenne).color)
                    }
                    Spacer()
                    let values = notes.reversed().compactMap { $0.nonSignificatif ? nil : $0.on20 }
                    if values.count >= 2 { Sparkline(values: values).frame(width: 140, height: 50) }
                }
            }
            Section("Notes") {
                ForEach(notes) { n in
                    HStack(spacing: 12) {
                        GradeChip(value: n.valeur, sur: n.noteSur, on20: n.on20)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(n.devoir.isEmpty ? "Évaluation" : n.devoir).font(.subheadline.weight(.semibold))
                                if n.isRecent { Text("Nouveau").font(.caption2.weight(.bold)).foregroundStyle(Color.accentColor) }
                            }
                            Text(details(n)).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if let v = n.on20, let c = n.classOn20, !n.nonSignificatif {
                            let delta = v - c
                            Text("\(delta >= 0 ? "▲" : "▼") \(ED.avg(abs(delta), digits: 1))")
                                .font(.caption.weight(.bold)).monospacedDigit()
                                .foregroundStyle(delta >= 0 ? .green : .red)
                                .accessibilityLabel(delta >= 0 ? "Au-dessus de la classe" : "En dessous de la classe")
                        }
                    }
                }
            }
        }
        .navigationTitle(subject.nom)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func details(_ n: Note) -> String {
        var parts: [String] = []
        if let d = n.date { parts.append(ED.format(d, "dMMM")) }
        if n.coefValue != 1 { parts.append("coef \(n.coef)") }
        if let c = n.moyenneClasse, !c.isEmpty { parts.append("classe \(c)") }
        if n.nonSignificatif { parts.append("non comptée") }
        return parts.joined(separator: " · ")
    }
}
