import SwiftUI

struct AgendaView: View {
    @Environment(AppModel.self) private var model
    @State private var selected: Date = AgendaView.defaultDay()
    @State private var showPicker = false

    /// Le week-end, on affiche le lundi suivant.
    static func defaultDay(_ d: Date = .now) -> Date {
        let day = ED.startOfDay(d)
        let w = ED.calendar.component(.weekday, from: day)
        return w == 7 ? ED.addDays(day, 2) : w == 1 ? ED.addDays(day, 1) : day
    }

    private var monday: Date { ED.monday(of: selected) }

    var body: some View {
        VStack(spacing: 0) {
            toolbarRow
            if let s = model.student {
                Loader(id: [s.id.description, ED.iso(monday), model.refreshID.uuidString]) {
                    try await model.api().emploiDuTemps(eleveId: s.id, debut: monday, fin: ED.addDays(monday, 6))
                } content: { week in
                    WeekContent(week: week, monday: monday, selected: $selected)
                }
                .frame(maxHeight: .infinity, alignment: .top)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Agenda")
        .navigationBarTitleDisplayMode(.inline)
        .schoolToolbar()
        .sheet(isPresented: $showPicker) {
            WeekPicker(selection: $selected)
        }
    }

    /// Comme Outlook : [Aujourd'hui] ‹ › « 7 – 11 déc. · Sem. 50 ⌄ »
    private var toolbarRow: some View {
        let isToday = ED.iso(selected) == ED.iso(AgendaView.defaultDay())
        return HStack(spacing: 4) {
            Button("Aujourd'hui") { withAnimation(.snappy) { selected = AgendaView.defaultDay() } }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(isToday)
            Button { move(weeks: -1) } label: { Image(systemName: "chevron.left").frame(width: 36, height: 36) }
                .accessibilityLabel("Semaine précédente")
            Button { move(weeks: 1) } label: { Image(systemName: "chevron.right").frame(width: 36, height: 36) }
                .accessibilityLabel("Semaine suivante")
            Button { showPicker = true } label: {
                HStack(spacing: 6) {
                    Text(weekLabel).font(.headline).foregroundStyle(.primary).lineLimit(1).minimumScaleFactor(0.8)
                    Text("Sem. \(ED.weekNumber(monday))").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        .padding(.horizontal, 6).padding(.vertical, 2).background(Color(.tertiarySystemFill), in: Capsule())
                    Image(systemName: "chevron.down").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                }
            }
            .accessibilityHint("Choisir une semaine dans le calendrier")
            Spacer(minLength: 0)
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
    }

    private var weekLabel: String {
        let friday = ED.addDays(monday, 4)
        let sameMonth = ED.calendar.component(.month, from: monday) == ED.calendar.component(.month, from: friday)
        return sameMonth
            ? "\(ED.format(monday, "d")) – \(ED.format(friday, "dMMM"))"
            : "\(ED.format(monday, "dMMM")) – \(ED.format(friday, "dMMM"))"
    }

    private func move(weeks: Int) {
        withAnimation(.snappy) { selected = ED.addDays(monday, 7 * weeks) }
    }
}

private struct WeekContent: View {
    let week: [Cours]
    let monday: Date
    @Binding var selected: Date

    private var days: [Date] {
        // Samedi seulement s'il y a cours ; jamais le dimanche.
        (0 ..< 6).map { ED.addDays(monday, $0) }.filter { d in
            ED.calendar.component(.weekday, from: d) != 7 || week.contains { ED.calendar.isDate($0.start, inSameDayAs: d) }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                ForEach(days, id: \.self) { d in
                    let on = ED.calendar.isDate(d, inSameDayAs: selected)
                    let isToday = ED.calendar.isDateInToday(d)
                    let has = week.contains { !$0.annule && ED.calendar.isDate($0.start, inSameDayAs: d) }
                    Button { withAnimation(.snappy) { selected = d } } label: {
                        VStack(spacing: 3) {
                            Text(ED.format(d, "EEE").replacingOccurrences(of: ".", with: "").capitalizedFirst).font(.caption.weight(.medium))
                            Text(ED.format(d, "d")).font(.title3.weight(.bold)).monospacedDigit()
                            Circle().fill(has ? (on ? Color.white : Color.accentColor) : .clear).frame(width: 5, height: 5)
                        }
                        .foregroundStyle(on ? .white : isToday ? Color.accentColor : .primary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(on ? Color.accentColor : Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(ED.format(d, "EEEEdMMMM"))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal)
            .padding(.bottom, 8)

            let courses = week.filter { ED.calendar.isDate($0.start, inSameDayAs: selected) }
            DayTimeline(courses: courses)
                .id(ED.iso(selected))
                .transition(.opacity)
                .simultaneousGesture(
                    DragGesture(minimumDistance: 30).onEnded { v in
                        guard abs(v.translation.width) > 60, abs(v.translation.width) > abs(v.translation.height) * 1.5 else { return }
                        step(v.translation.width < 0 ? 1 : -1)
                    }
                )
        }
    }

    /// Jour suivant / précédent (en sautant le week-end, et en changeant de semaine si besoin).
    private func step(_ dir: Int) {
        var d = ED.addDays(selected, dir)
        while ED.isWeekend(d) && !week.contains(where: { ED.calendar.isDate($0.start, inSameDayAs: d) }) { d = ED.addDays(d, dir) }
        withAnimation(.snappy) { selected = d }
    }
}

private struct DayTimeline: View {
    let courses: [Cours]

    var body: some View {
        if courses.isEmpty {
            ScrollView {
                ContentUnavailableView("Aucun cours ce jour-là", systemImage: "sun.max", description: Text("Aucun cours n’est prévu ce jour-là."))
                    .padding(.top, 40)
            }
        } else {
            TimelineView(.periodic(from: .now, by: 60)) { ctx in
                List {
                    ForEach(Array(courses.enumerated()), id: \.element.id) { item in
                        let c = item.element
                        if item.offset > 0 {
                            let gap = c.start.timeIntervalSince(courses[item.offset - 1].end) / 60
                            if gap >= 30 {
                                Text("Pause · \(pauseLabel(Int(gap)))")
                                    .font(.caption).foregroundStyle(.secondary)
                                    .frame(maxWidth: .infinity)
                                    .listRowBackground(Color.clear)
                                    .listRowSeparator(.hidden)
                            }
                        }
                        CourseRow(c: c, now: ctx.date)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: Metrics.gutter, bottom: 4, trailing: Metrics.gutter))
                            .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
            }
        }
    }
}

/// 90 -> "1 h 30", 45 -> "45 min"
private func pauseLabel(_ minutes: Int) -> String {
    guard minutes >= 60 else { return "\(minutes) min" }
    let m = minutes % 60
    return m > 0 ? "\(minutes / 60) h \(m)" : "\(minutes / 60) h"
}

private struct CourseRow: View {
    let c: Cours
    let now: Date

    var body: some View {
        let live = !c.annule && c.start <= now && c.end > now
        let past = c.end <= now
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .trailing, spacing: 2) {
                Text(ED.time(c.start)).font(.subheadline.weight(.semibold))
                Text(ED.time(c.end)).font(.caption).foregroundStyle(.secondary)
            }
            .monospacedDigit()
            .frame(width: 48, alignment: .trailing)

            HStack(spacing: 0) {
                Rectangle().fill(Color.subject(c.color)).frame(width: 4)
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 6) {
                        Text(c.matiere).font(.headline).strikethrough(c.annule)
                        if c.annule { pill("Annulé", .orange) }
                        else if c.modifie { pill("Modifié", .blue) }
                        if live { pill("En cours", .green) }
                    }
                    HStack(spacing: 12) {
                        if !c.salle.isEmpty { Label(c.salle, systemImage: "mappin.and.ellipse") }
                        if !c.prof.isEmpty { Label(c.prof, systemImage: "person") }
                    }
                    .font(.caption).foregroundStyle(.secondary).labelStyle(.titleAndIcon)
                    if live {
                        ProgressView(value: now.timeIntervalSince(c.start), total: c.end.timeIntervalSince(c.start)).tint(.green)
                    }
                }
                .padding(Metrics.inner)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(Color.subject(c.color).opacity(0.1))
            .clipShape(RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Metrics.innerRadius, style: .continuous).stroke(live ? Color.green : .clear, lineWidth: 2))
            .opacity(past || c.annule ? 0.55 : 1)
        }
        .accessibilityElement(children: .combine)
    }

    private func pill(_ t: String, _ color: Color) -> some View {
        Text(t).font(.caption2.weight(.bold)).foregroundStyle(color)
            .padding(.horizontal, 7).padding(.vertical, 2)
            .background(color.opacity(0.14), in: Capsule())
    }
}

/// Calendrier iOS pour aller directement à une semaine (lundi en premier, comme Outlook).
private struct WeekPicker: View {
    @Binding var selection: Date
    @Environment(\.dismiss) private var dismiss
    @State private var draft: Date

    init(selection: Binding<Date>) {
        _selection = selection
        _draft = State(initialValue: selection.wrappedValue)
    }

    var body: some View {
        NavigationStack {
            DatePicker("Date", selection: $draft, displayedComponents: .date)
                .datePickerStyle(.graphical)
                .padding(.horizontal)
                .navigationTitle("Aller à une semaine")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } }
                    ToolbarItem(placement: .primaryAction) {
                        Button("Aujourd'hui") { draft = .now }
                    }
                }
        }
        .presentationDetents([.medium, .large])
        .onChange(of: draft) { _, new in
            // Un toucher sur un jour suffit, comme dans Outlook.
            if !ED.calendar.isDate(new, inSameDayAs: selection) {
                selection = AgendaView.defaultDay(new)
                dismiss()
            }
        }
    }
}
