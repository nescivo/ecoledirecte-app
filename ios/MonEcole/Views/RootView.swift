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
        TabView(selection: $model.tab) {
            NavigationStack { HomeView() }
                .tabItem { Label("Aujourd'hui", systemImage: "house") }
                .tag(AppTab.home)
            NavigationStack { NotesView() }
                .tabItem { Label("Notes", systemImage: "chart.bar") }
                .tag(AppTab.notes)
            NavigationStack { AgendaView() }
                .tabItem { Label("Agenda", systemImage: "calendar") }
                .tag(AppTab.agenda)
            NavigationStack { DevoirsView() }
                .tabItem { Label("Devoirs", systemImage: "checklist") }
                .tag(AppTab.devoirs)
            NavigationStack { MessagesView() }
                .tabItem { Label("Messages", systemImage: "envelope") }
                .tag(AppTab.messages)
        }
    }
}

/// Barre du haut commune : compte (à gauche) et enfant affiché (à droite, sauf messagerie).
struct SchoolToolbar: ViewModifier {
    @Environment(AppModel.self) private var model
    var showChild = true
    @State private var confirmLogout = false

    func body(content: Content) -> some View {
        content
            .toolbar {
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
