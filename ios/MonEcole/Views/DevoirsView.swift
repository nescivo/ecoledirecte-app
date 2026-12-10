import SwiftUI

private enum DevoirsMode: Hashable { case travail, seances }

struct DevoirsView: View {
    @Environment(AppModel.self) private var model
    @State private var mode: DevoirsMode = .travail

    var body: some View {
        Group {
            if let s = model.student {
                switch mode {
                case .travail:
                    Loader(id: [s.id.description, model.refreshID.uuidString]) {
                        try await model.api().devoirs(eleveId: s.id)
                    } content: { all in
                        DevoirsList(all: all, eleveId: s.id)
                    }
                case .seances:
                    SeancesView(eleveId: s.id)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground))
        .safeAreaInset(edge: .top, spacing: 0) {
            Picker("Affichage", selection: $mode) {
                Text("Travail à faire").tag(DevoirsMode.travail)
                Text("Contenu des séances").tag(DevoirsMode.seances)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, Metrics.gutter)
            .padding(.vertical, 8)
            .background(.bar)
        }
        .navigationTitle("Devoirs")
        .schoolToolbar()
    }
}

private enum HWFilter: Hashable { case todo, tests, all }

private struct DevoirsList: View {
    @Environment(AppModel.self) private var model
    let all: [DevoirResume]
    let eleveId: Int

    @State private var filter: HWFilter = .todo
    @State private var details: [Int: DevoirDetail] = [:]
    /// Les devoirs cochés pendant la visite restent visibles (barrés) jusqu'au changement de filtre.
    @State private var touched = Set<Int>()

    private var upcoming: [DevoirResume] {
        let today = ED.iso(.now)
        return all.filter { $0.date >= today }
    }

    private func visible(_ d: DevoirResume) -> Bool {
        switch filter {
        case .all: return true
        case .tests: return d.interrogation
        case .todo: return !model.isDone(d) || touched.contains(d.id)
        }
    }

    var body: some View {
        let list = upcoming
        let left = list.filter { !model.isDone($0) }.count
        let done = list.count - left
        let tests = list.filter(\.interrogation).count
        let dates = Array(Set(list.map(\.date))).sorted()

        List {
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .center, spacing: 14) {
                        Text("\(left)").font(.system(size: 44, weight: .bold, design: .rounded)).foregroundStyle(Color.accentColor).monospacedDigit()
                        VStack(alignment: .leading, spacing: 2) {
                            Text(left == 0 ? "Tous les devoirs sont faits" : "devoir\(left > 1 ? "s" : "") à faire").font(.headline)
                            Text("\(done) terminé\(done > 1 ? "s" : "") · \(tests) contrôle\(tests > 1 ? "s" : "") à venir").font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    if !list.isEmpty { ProgressView(value: Double(done), total: Double(list.count)) }
                }
                .padding(.vertical, 4)

                Picker("Afficher", selection: Binding(get: { filter }, set: { filter = $0; touched = [] })) {
                    Text("À faire").tag(HWFilter.todo)
                    Text("Contrôles").tag(HWFilter.tests)
                    Text("Tout").tag(HWFilter.all)
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 0, trailing: 0))
            }

            if !list.contains(where: visible) {
                ContentUnavailableView(
                    filter == .tests ? "Aucun contrôle prévu" : list.isEmpty ? "Aucun devoir à venir" : "Tous les devoirs sont faits",
                    systemImage: filter == .tests ? "checkmark.seal" : "checkmark.circle",
                    description: Text(filter == .todo && !list.isEmpty ? "Le filtre « Tout » affiche les devoirs terminés." : "")
                )
                .listRowBackground(Color.clear)
            }

            ForEach(dates, id: \.self) { date in
                let dayAll = list.filter { $0.date == date }
                let items = dayAll.filter(visible)
                if !items.isEmpty {
                    Section {
                        ForEach(items) { d in row(d) }
                    } header: {
                        dayHeader(date, dayAll)
                    }
                }
            }
        }
        .animation(.snappy, value: filter)
        .task(id: eleveId) { await loadDetails(dates) }
    }

    private func dayHeader(_ date: String, _ dayAll: [DevoirResume]) -> some View {
        let day = ED.day(date) ?? .now
        let n = ED.calendar.dateComponents([.day], from: ED.startOfDay(.now), to: day).day ?? 0
        let doneCount = dayAll.filter { model.isDone($0) }.count
        return HStack {
            Text(ED.relativeDay(day)).font(.headline).foregroundStyle(.primary)
            if n > 1 { Text("dans \(n) jours").foregroundStyle(.secondary) }
            Spacer()
            Text("\(doneCount)/\(dayAll.count)")
                .font(.caption.weight(.bold)).monospacedDigit()
                .foregroundStyle(doneCount == dayAll.count ? .green : .secondary)
        }
        .textCase(nil)
    }

    private func row(_ d: DevoirResume) -> some View {
        let isDone = model.isDone(d)
        let detail = details[d.id]
        return HStack(alignment: .top, spacing: 6) {
            DoneButton(done: isDone, busy: model.homeworkPending.contains(d.id)) { toggle(d) }
                .padding(.leading, -12)
                .padding(.top, -8)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(d.matiere).font(.headline).strikethrough(isDone).foregroundStyle(isDone ? .secondary : .primary)
                    if d.interrogation {
                        Text("Contrôle").font(.caption2.weight(.bold)).foregroundStyle(.orange)
                            .padding(.horizontal, 7).padding(.vertical, 2).background(.orange.opacity(0.14), in: Capsule())
                    }
                }
                if let detail {
                    HTMLText(html: detail.contenuHTML)
                        .font(.subheadline)
                        .foregroundStyle(isDone ? .secondary : .primary)
                } else {
                    Text("Chargement de la consigne…").font(.subheadline).redacted(reason: .placeholder)
                }
                if let files = detail?.files, !files.isEmpty {
                    ForEach(files) { f in FileRow(file: f, compact: true) }
                }
                Text(given(d, detail)).font(.caption).foregroundStyle(.secondary)
            }
        }
        .swipeActions(edge: .leading) {
            Button { toggle(d) } label: {
                Label(isDone ? "À faire" : "Fait", systemImage: isDone ? "arrow.uturn.backward" : "checkmark")
            }
            .tint(isDone ? .gray : .green)
        }
    }

    private func given(_ d: DevoirResume, _ detail: DevoirDetail?) -> String {
        var parts: [String] = []
        if let g = ED.day(d.donneLe) { parts.append("Donné le \(ED.format(g, "dMMM"))") }
        if let p = detail?.prof, !p.isEmpty { parts.append(p) }
        return parts.joined(separator: " · ")
    }

    private func toggle(_ d: DevoirResume) {
        touched.insert(d.id)
        model.toggle(d, eleveId: eleveId)
    }

    /// Les consignes arrivent jour par jour (une requête par date).
    private func loadDetails(_ dates: [String]) async {
        guard let api = try? model.api() else { return }
        for date in dates {
            if Task.isCancelled { return }
            guard let list = try? await api.devoirsDuJour(eleveId: eleveId, date: date) else { continue }
            for x in list { details[x.id] = x }
        }
    }
}

// MARK: - Contenu des séances

/// Ce qui a été vu en classe, semaine par semaine (du lundi au vendredi).
private struct SeancesView: View {
    @Environment(AppModel.self) private var model
    let eleveId: Int
    @State private var monday = ED.monday(of: .now)

    private var days: [String] { (0 ..< 5).map { ED.iso(ED.addDays(monday, $0)) } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Metrics.gap) {
                weekBar
                Loader(id: [String(eleveId), ED.iso(monday), model.refreshID.uuidString]) {
                    try await model.api().seances(eleveId: eleveId, days: days)
                } content: { byDay in
                    let filled = days.filter { !(byDay[$0] ?? []).isEmpty }
                    if filled.isEmpty {
                        Card {
                            ContentUnavailableView("Aucun contenu de séance", systemImage: "book", description: Text("Rien n'a été renseigné pour cette semaine."))
                        }
                    } else {
                        ForEach(filled, id: \.self) { day in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(ED.relativeDay(ED.day(day) ?? .now)).font(.headline)
                                ForEach(byDay[day] ?? []) { seance in SeanceCard(seance: seance) }
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, Metrics.gutter)
            .padding(.vertical, Metrics.gap)
        }
        .refreshable { model.refresh() }
    }

    private var weekBar: some View {
        let friday = ED.addDays(monday, 4)
        let isCurrent = monday == ED.monday(of: .now)
        return HStack(spacing: 8) {
            Button { withAnimation(.snappy) { monday = ED.addDays(monday, -7) } } label: {
                Image(systemName: "chevron.left").frame(width: 36, height: 36)
            }
            .accessibilityLabel("Semaine précédente")
            VStack(spacing: 1) {
                Text("Semaine \(ED.weekNumber(monday))").font(.subheadline.weight(.semibold))
                Text("du \(ED.format(monday, "dMMM")) au \(ED.format(friday, "dMMM"))").font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
            if !isCurrent {
                Button("Aujourd'hui") { withAnimation(.snappy) { monday = ED.monday(of: .now) } }
                    .font(.caption.weight(.semibold))
            }
            Button { withAnimation(.snappy) { monday = ED.addDays(monday, 7) } } label: {
                Image(systemName: "chevron.right").frame(width: 36, height: 36)
            }
            .accessibilityLabel("Semaine suivante")
        }
        .padding(6)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous))
    }
}

private struct SeanceCard: View {
    let seance: Seance

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(seance.matiere).font(.subheadline.weight(.semibold))
                Spacer(minLength: 8)
                if let p = seance.prof, !p.isEmpty { Text(p).font(.caption).foregroundStyle(.secondary) }
            }
            if !seance.html.isEmpty { HTMLText(html: seance.html).font(.subheadline) }
            if !seance.files.isEmpty {
                ForEach(seance.files) { f in FileRow(file: f, compact: true) }
            }
        }
        .padding(Metrics.pad)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
    }
}
