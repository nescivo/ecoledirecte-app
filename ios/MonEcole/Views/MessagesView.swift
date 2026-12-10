import SwiftUI

struct MessagesView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loader(id: model.refreshID) {
            try await model.api().messages()
        } content: { inbox in
            MessagesList(inbox: inbox)
        }
        .navigationTitle("Messages")
        .schoolToolbar(showChild: false) // la messagerie montre déjà tous les enfants
    }
}

private struct MessagesList: View {
    @Environment(AppModel.self) private var model
    let inbox: Inbox

    @State private var folder = "all"
    @State private var onlyUnread = false
    @State private var query = ""
    @State private var readIds = Set<String>()
    @State private var bodies: [String: String] = [:]
    @State private var indexing = false
    @State private var indexStarted = false

    private var multi: Bool { inbox.boxes.count > 1 }

    private func isRead(_ m: MessageResume) -> Bool { m.read || readIds.contains(m.id) }

    private func folderLabel(_ key: String) -> String {
        key == "all" ? (multi ? "Tous les messages" : "Boîte de réception") : model.boxInfo(key, in: inbox.boxes).label
    }

    private func unread(in key: String) -> Int {
        inbox.items.filter { (key == "all" || $0.box == key) && !isRead($0) }.count
    }

    private var terms: [String] { query.folded.split(separator: " ").map(String.init).filter { !$0.isEmpty } }

    private var list: [MessageResume] {
        if !terms.isEmpty {
            // Une recherche porte sur tous les dossiers, comme « Toutes les boîtes » de Mail / Outlook.
            return inbox.items.filter { m in
                let hay = "\(m.subject) \(m.sender) \(bodies[m.id] ?? "")".folded
                return terms.allSatisfy { hay.contains($0) }
            }
        }
        return inbox.items.filter { (folder == "all" || $0.box == folder) && (!onlyUnread || !isRead($0)) }
    }

    var body: some View {
        let items = list
        List {
            if !inbox.unavailable.isEmpty && terms.isEmpty {
                Label("Messages de \(inbox.unavailable.joined(separator: ", ")) non accessibles depuis ce compte.", systemImage: "exclamationmark.triangle")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            if !terms.isEmpty {
                Section {
                    EmptyView()
                } footer: {
                    Text("\(items.count) résultat\(items.count > 1 ? "s" : "") · objet, expéditeur\(indexing ? " (recherche dans le contenu…)" : " et contenu des messages lus")")
                }
            }
            if items.isEmpty {
                ContentUnavailableView(
                    !terms.isEmpty ? "Aucun résultat" : onlyUnread ? "Tout est lu" : "Aucun message",
                    systemImage: !terms.isEmpty ? "magnifyingglass" : "tray",
                    description: Text(!terms.isEmpty ? "Les messages non lus sont cherchés par objet et expéditeur (les ouvrir les marquerait comme lus)." : "")
                )
                .listRowBackground(Color.clear)
            }
            ForEach(groups(items), id: \.title) { g in
                Section(g.title) {
                    ForEach(g.items) { m in
                        NavigationLink(value: m) {
                            MessageRow(m: m, read: isRead(m), showBox: multi && (folder == "all" || !terms.isEmpty), boxes: inbox.boxes, terms: terms, snippet: snippet(m))
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .navigationTitle(terms.isEmpty ? folderLabel(folder) : "Recherche")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarTitleMenu {
            if multi {
                ForEach(["all"] + inbox.boxes.map(\.key), id: \.self) { key in
                    Button {
                        folder = key
                    } label: {
                        let n = unread(in: key)
                        Label("\(folderLabel(key))\(n > 0 ? " (\(n))" : "")", systemImage: folder == key ? "checkmark" : key == "all" ? "tray.2" : key == "F" ? "house" : "person")
                    }
                }
            }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    withAnimation(.snappy) { onlyUnread.toggle() }
                } label: {
                    Image(systemName: onlyUnread ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                }
                .accessibilityLabel(onlyUnread ? "Afficher tous les messages" : "Afficher seulement les non lus")
            }
        }
        .safeAreaInset(edge: .bottom) {
            if onlyUnread && terms.isEmpty {
                Text("Filtré par : non lus (\(unread(in: folder)))")
                    .font(.footnote.weight(.semibold))
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(.regularMaterial, in: Capsule())
                    .padding(.bottom, 6)
            }
        }
        .searchable(text: $query, prompt: multi ? "Rechercher dans tous les messages" : "Rechercher")
        .onChange(of: query) { _, q in
            if !q.isEmpty && !indexStarted { Task { await indexBodies() } }
        }
        .navigationDestination(for: MessageResume.self) { m in
            MessageDetailView(m: m, boxes: inbox.boxes) { readIds.insert(m.id) }
        }
    }

    private struct MailGroup { let title: String; let items: [MessageResume] }

    /// Groupes de dates à la Outlook.
    private func groups(_ items: [MessageResume]) -> [MailGroup] {
        let cal = ED.calendar
        let today = ED.startOfDay(.now)
        let monday = ED.monday(of: today)
        func bucket(_ d: Date) -> String {
            let day = ED.startOfDay(d)
            if day >= today { return "Aujourd'hui" }
            if day >= ED.addDays(today, -1) { return "Hier" }
            if day >= monday { return "Cette semaine" }
            if day >= ED.addDays(monday, -7) { return "La semaine dernière" }
            if cal.isDate(day, equalTo: today, toGranularity: .month) { return "Ce mois-ci" }
            return "Plus ancien"
        }
        var out: [MailGroup] = []
        for m in items {
            let b = bucket(m.date)
            if let last = out.last, last.title == b {
                out[out.count - 1] = MailGroup(title: b, items: last.items + [m])
            } else {
                out.append(MailGroup(title: b, items: [m]))
            }
        }
        return out
    }

    private func snippet(_ m: MessageResume) -> String? {
        guard !terms.isEmpty, let body = bodies[m.id] else { return nil }
        let clean = body.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let folded = clean.folded
        guard let t = terms.first(where: { folded.contains($0) }), let r = folded.range(of: t) else { return nil }
        let offset = folded.distance(from: folded.startIndex, to: r.lowerBound)
        let start = max(0, offset - 40)
        var out = start > 0 ? "… " : ""
        out += clean.dropFirst(start).prefix(140)
        if start + 140 < clean.count { out += " …" }
        return out
    }

    /// Indexe le contenu des messages déjà lus (les 150 plus récents), une seule fois.
    private func indexBodies() async {
        indexStarted = true
        indexing = true
        defer { indexing = false }
        guard let api = try? model.api() else { return }
        for m in inbox.items.filter({ isRead($0) }).prefix(150) {
            if Task.isCancelled { return }
            var r = m
            r.read = true
            if let text = await api.messageText(r) { bodies[m.id] = text }
        }
    }
}

private struct MessageRow: View {
    @Environment(AppModel.self) private var model
    let m: MessageResume
    let read: Bool
    let showBox: Bool
    let boxes: [Mailbox]
    let terms: [String]
    let snippet: String?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Circle()
                .fill(read ? Color.clear : Color.accentColor)
                .frame(width: 10, height: 10)
                .padding(.top, 6)
                .accessibilityLabel(read ? "" : "Non lu")
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(highlighted(m.sender, terms: terms)).font(.body.weight(read ? .regular : .semibold)).lineLimit(1)
                    Spacer(minLength: 8)
                    Text(dateLabel(m.date)).font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                }
                HStack(alignment: .firstTextBaseline) {
                    Text(highlighted(m.subject.isEmpty ? "(sans objet)" : m.subject, terms: terms))
                        .font(.subheadline.weight(read ? .regular : .medium))
                        .foregroundStyle(read ? .secondary : .primary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    if m.hasFiles { Image(systemName: "paperclip").font(.caption).foregroundStyle(.secondary) }
                    if showBox {
                        let info = model.boxInfo(m.box, in: boxes)
                        BoxTag(label: info.label, color: info.color)
                    }
                }
                if let snippet {
                    Text(highlighted(snippet, terms: terms)).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
            }
        }
        .padding(.vertical, 2)
    }

    /// Comme Mail : heure aujourd'hui, « Hier », jour de la semaine, puis date.
    private func dateLabel(_ d: Date) -> String {
        let cal = ED.calendar
        if cal.isDateInToday(d) { return ED.time(d) }
        if cal.isDateInYesterday(d) { return "Hier" }
        if let days = cal.dateComponents([.day], from: ED.startOfDay(d), to: ED.startOfDay(.now)).day, days < 7 {
            return ED.format(d, "EEEE").capitalizedFirst
        }
        return ED.format(d, "dMMM")
    }
}

struct MessageDetailView: View {
    @Environment(AppModel.self) private var model
    let m: MessageResume
    let boxes: [Mailbox]
    let onRead: () -> Void

    var body: some View {
        Loader(id: m.id) {
            try await model.api().message(m)
        } content: { d in
            ScrollView {
                VStack(alignment: .leading, spacing: Metrics.gap) {
                    Text(d.resume.subject.isEmpty ? "(sans objet)" : d.resume.subject)
                        .font(.title2.bold())
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(alignment: .top, spacing: 12) {
                        SenderAvatar(name: m.sender, size: 44)
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(alignment: .firstTextBaseline) {
                                Text(m.sender).font(.headline)
                                Spacer()
                                Text(ED.format(m.date, "EEEdMMMHHmm").capitalizedFirst).font(.caption).foregroundStyle(.secondary)
                            }
                            if boxes.count > 1 {
                                let info = model.boxInfo(m.box, in: boxes)
                                HStack(spacing: 4) {
                                    Text("À :").foregroundStyle(.secondary)
                                    BoxTag(label: info.label == "Famille" ? "Famille (parents)" : info.label, color: info.color)
                                }
                                .font(.subheadline)
                            }
                        }
                    }
                    Divider()
                    HTMLText(html: d.html)
                    if d.filesCount > 0 {
                        Label("\(d.filesCount) pièce\(d.filesCount > 1 ? "s" : "") jointe\(d.filesCount > 1 ? "s" : "") — à consulter sur EcoleDirecte", systemImage: "paperclip")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, Metrics.gutter)
                .padding(.vertical, Metrics.gap)
                .frame(maxWidth: 820, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .onAppear(perform: onRead)
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
