import SwiftUI

struct HomeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            if let s = model.student {
                VStack(alignment: .leading, spacing: Metrics.gap) {
                    header(s)
                    InfosCard(student: s)
                    NowCard(student: s)
                    GradesCard(student: s)
                    HomeworkCard(student: s)
                    InboxCard()
                }
                .padding(.horizontal, Metrics.gutter)
                .padding(.bottom, Metrics.gap * 1.5)
            } else {
                ContentUnavailableView("Aucun élève", systemImage: "person.crop.circle.badge.questionmark", description: Text("Ce compte n'est rattaché à aucun élève."))
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Aujourd'hui")
        .schoolToolbar()
        .refreshable { model.refresh() }
    }

    private func header(_ s: Student) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(ED.format(.now, "EEEEdMMMM").capitalizedFirst)
                .font(.subheadline).foregroundStyle(.secondary)
            Text("\(ED.calendar.component(.hour, from: .now) >= 18 ? "Bonsoir" : "Bonjour"), \(model.account?.prenom ?? "")").font(.title2.bold())
            if model.account?.isParent == true {
                (Text("La journée de ") + Text(s.prenom).bold() + Text(s.classe.map { " · \($0)" } ?? ""))
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        }
    }
}

// MARK: - En ce moment

private struct NowCard: View {
    @Environment(AppModel.self) private var model
    let student: Student

    var body: some View {
        Card(title: "En ce moment", systemImage: "clock", actionTitle: "Agenda", action: { model.open(.agenda) }) {
            Loader(id: [student.id.description, model.refreshID.uuidString]) {
                try await model.api().emploiDuTemps(eleveId: student.id, debut: ED.startOfDay(.now), fin: ED.startOfDay(.now))
            } content: { courses in
                TimelineView(.periodic(from: .now, by: 60)) { ctx in
                    content(courses, now: ctx.date)
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ courses: [Cours], now: Date) -> some View {
        let active = courses.filter { !$0.annule }
        let live = active.first { $0.start <= now && $0.end > now }
        let next = active.first { $0.start > now }
        if courses.isEmpty {
            Text("Aucun cours aujourd'hui").font(.headline)
        } else if let focus = live ?? next {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top, spacing: 12) {
                    RoundedRectangle(cornerRadius: 2).fill(Color.subject(focus.color)).frame(width: 4)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(live != nil ? "En cours" : "À suivre").font(.caption.weight(.semibold)).foregroundStyle(live != nil ? .green : .secondary)
                        Text(focus.matiere).font(.title3.bold())
                        Text("\(ED.time(focus.start)) – \(ED.time(focus.end))\(focus.salle.isEmpty ? "" : " · \(focus.salle)")\(focus.prof.isEmpty ? "" : " · \(focus.prof)")")
                            .font(.subheadline).foregroundStyle(.secondary)
                        if live != nil {
                            let total = focus.end.timeIntervalSince(focus.start)
                            let left = Int(ceil(focus.end.timeIntervalSince(now) / 60))
                            HStack {
                                ProgressView(value: now.timeIntervalSince(focus.start), total: total).tint(.green)
                                Text("encore \(left) min").font(.caption.weight(.semibold)).foregroundStyle(.green).monospacedDigit()
                            }
                            .padding(.top, 4)
                        }
                    }
                }
                .fixedSize(horizontal: false, vertical: true)

                let rest = courses.filter { $0.start > focus.start }
                if !rest.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(rest) { c in
                            HStack(spacing: 10) {
                                Text(ED.time(c.start)).font(.subheadline).monospacedDigit().foregroundStyle(.secondary).frame(width: 46, alignment: .leading)
                                Circle().fill(Color.subject(c.color)).frame(width: 8, height: 8)
                                Text(c.matiere).font(.subheadline).strikethrough(c.annule).foregroundStyle(c.annule ? .secondary : .primary)
                                if c.annule { Text("Annulé").font(.caption.weight(.semibold)).foregroundStyle(.orange) }
                            }
                        }
                    }
                    .padding(Metrics.inner)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous))
                }
            }
        } else {
            Text("Les cours sont terminés pour aujourd'hui.").font(.headline)
        }
    }
}

// MARK: - Notes

private struct GradesCard: View {
    @Environment(AppModel.self) private var model
    let student: Student

    var body: some View {
        Card(title: "Notes", systemImage: "chart.bar", actionTitle: "Toutes", action: { model.open(.notes) }) {
            Loader(id: [student.id.description, model.refreshID.uuidString]) {
                try await model.api().notes(eleveId: student.id)
            } content: { data in
                let periode = data.currentPeriode()
                let inP = data.notes.filter { $0.codePeriode == periode?.id }
                let avg = periode?.moyenneGenerale ?? NotesData.moyenne(inP)
                let latest = data.notes.sorted { ($0.dateSaisie ?? $0.date ?? .distantPast) > ($1.dateSaisie ?? $1.date ?? .distantPast) }.prefix(4)
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(ED.avg(avg)).font(.system(size: 40, weight: .bold, design: .rounded)).foregroundStyle(Tier(avg).color)
                        Text("/20").font(.headline).foregroundStyle(.secondary)
                        Spacer()
                        Text("Moyenne · \(periode?.nom ?? "")").font(.footnote).foregroundStyle(.secondary)
                    }
                    Divider()
                    ForEach(Array(latest)) { n in
                        HStack(spacing: 12) {
                            GradeChip(value: n.valeur, sur: n.noteSur, on20: n.on20)
                            VStack(alignment: .leading, spacing: 1) {
                                HStack(spacing: 6) {
                                    Text(n.matiere).font(.subheadline.weight(.semibold))
                                    if n.isRecent { Circle().fill(Color.accentColor).frame(width: 7, height: 7).accessibilityLabel("Nouvelle") }
                                }
                                Text("\(n.devoir)\(n.date.map { " · \(ED.format($0, "dMMM"))" } ?? "")")
                                    .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            }
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Devoirs

private struct HomeworkCard: View {
    @Environment(AppModel.self) private var model
    let student: Student

    var body: some View {
        Card(title: "Devoirs", systemImage: "checklist", actionTitle: "Tous", action: { model.open(.devoirs) }) {
            Loader(id: [student.id.description, model.refreshID.uuidString]) {
                try await model.api().devoirs(eleveId: student.id)
            } content: { all in
                let todayKey = ED.iso(.now)
                let upcoming = all.filter { $0.date >= todayKey }
                if let first = upcoming.first, let day = first.day {
                    let list = upcoming.filter { $0.date == first.date }
                    let left = list.filter { !model.isDone($0) }.count
                    VStack(alignment: .leading, spacing: 4) {
                        (Text("Pour ") + Text(ED.relativeDay(day).lowercased()).bold() + Text(left > 0 ? " · \(left) à faire" : " · tout est fait ✓"))
                            .font(.subheadline).foregroundStyle(.secondary)
                        ForEach(list) { d in
                            HStack(spacing: 4) {
                                DoneButton(done: model.isDone(d), busy: model.homeworkPending.contains(d.id)) { model.toggle(d, eleveId: student.id) }
                                    .padding(.leading, -10)
                                Text(d.matiere).strikethrough(model.isDone(d)).foregroundStyle(model.isDone(d) ? .secondary : .primary)
                                if d.interrogation { Text("Contrôle").font(.caption.weight(.semibold)).foregroundStyle(.orange).padding(.horizontal, 8).padding(.vertical, 2).background(.orange.opacity(0.13), in: Capsule()) }
                            }
                        }
                    }
                } else {
                    Text("Aucun devoir à faire pour le moment").font(.headline)
                }
            }
        }
    }
}

// MARK: - Messages

private struct InboxCard: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Card(title: "Messagerie", systemImage: "envelope", actionTitle: "Ouvrir", action: { model.open(.messages) }) {
            Loader(id: model.refreshID) {
                try await model.api().messages()
            } content: { inbox in
                let unread = inbox.items.filter { !$0.read }
                let shown = Array((unread.isEmpty ? inbox.items : unread).prefix(3))
                VStack(alignment: .leading, spacing: 10) {
                    Text(unread.isEmpty ? "Aucun message non lu" : "\(unread.count) non lu\(unread.count > 1 ? "s" : "")")
                        .font(.headline)
                    ForEach(shown) { m in
                        HStack(spacing: 10) {
                            SenderAvatar(name: m.sender, size: 34)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(m.subject.isEmpty ? "(sans objet)" : m.subject).font(.subheadline.weight(m.read ? .regular : .semibold)).lineLimit(1)
                                HStack(spacing: 6) {
                                    Text(m.sender).font(.caption).foregroundStyle(.secondary)
                                    if inbox.boxes.count > 1 {
                                        let info = model.boxInfo(m.box, in: inbox.boxes)
                                        BoxTag(label: info.label, color: info.color)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Informations de l'établissement

/// Messages d'accueil publiés par l'établissement (post-it). Masqué s'il n'y en a pas.
private struct InfosCard: View {
    @Environment(AppModel.self) private var model
    let student: Student
    @State private var items: [PostIt] = []

    var body: some View {
        Group {
            if !items.isEmpty {
                Card(title: "Informations", systemImage: "info.circle") {
                    VStack(alignment: .leading, spacing: Metrics.inner) {
                        ForEach(Array(items.enumerated()), id: \.element.id) { i, p in
                            if i > 0 { Divider() }
                            VStack(alignment: .leading, spacing: 4) {
                                HTMLText(html: p.html).font(.subheadline)
                                let meta = [p.auteur, p.debut.isEmpty ? "" : "le \(p.debut)"].filter { !$0.isEmpty }.joined(separator: " · ")
                                if !meta.isEmpty { Text(meta).font(.caption).foregroundStyle(.secondary) }
                            }
                        }
                    }
                }
                .overlay(alignment: .leading) {
                    UnevenRoundedRectangle(topLeadingRadius: Metrics.radius, bottomLeadingRadius: Metrics.radius, style: .continuous)
                        .fill(Color.accentColor)
                        .frame(width: 4)
                }
                .clipShape(RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
            }
        }
        .task(id: [student.id.description, model.refreshID.uuidString]) {
            items = (try? await model.api().infos(eleveId: student.id)) ?? []
        }
    }
}
