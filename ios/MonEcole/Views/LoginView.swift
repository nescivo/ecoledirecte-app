import SwiftUI

struct LoginView: View {
    @Environment(AppModel.self) private var model
    @State private var identifiant = ""
    @State private var motdepasse = ""
    @State private var busy = false
    @State private var error: String?
    @State private var qcm: QCM?
    @State private var client = EDClient()
    @FocusState private var focus: Field?

    enum Field { case id, pwd }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(spacing: 10) {
                        Image(systemName: "graduationcap.fill")
                            .font(.system(size: 40))
                            .foregroundStyle(.white)
                            .frame(width: 84, height: 84)
                            .background(LinearGradient(colors: [Color(hex: "#5652f0"), Color(hex: "#8b5cf6")], startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                        Text("Mon École").font(.largeTitle.bold())
                        Text("Notes, agenda, devoirs et messages,\nau même endroit.")
                            .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                }

                if let notice = model.notice {
                    Section { Label(notice, systemImage: "info.circle").foregroundStyle(.orange) }
                }

                Section {
                    TextField("Identifiant EcoleDirecte", text: $identifiant)
                        .textContentType(.username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .id)
                        .submitLabel(.next)
                        .onSubmit { focus = .pwd }
                    SecureField("Mot de passe", text: $motdepasse)
                        .textContentType(.password)
                        .focused($focus, equals: .pwd)
                        .submitLabel(.go)
                        .onSubmit { Task { await login() } }
                } footer: {
                    Text("Le mot de passe n'est jamais enregistré par l'application. Seule la session est conservée dans le trousseau de l'iPhone.")
                }

                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }

                Section {
                    Button { Task { await login() } } label: {
                        HStack {
                            Spacer()
                            if busy { ProgressView() } else { Text("Se connecter").bold() }
                            Spacer()
                        }
                    }
                    .disabled(identifiant.isEmpty || motdepasse.isEmpty || busy)
                }

                Section {
                    Button {
                        model.attach(DemoService())
                    } label: {
                        Label("Essayer avec un compte démo", systemImage: "sparkles")
                    }
                } footer: {
                    Text("Données fictives : un parent et deux enfants, pour découvrir l'application.")
                }
            }
            .sheet(item: Binding(get: { qcm.map { QCMBox(qcm: $0) } }, set: { if $0 == nil { qcm = nil } })) { box in
                QCMSheet(qcm: box.qcm) { choice in
                    qcm = nil
                    Task { await answer(choice) }
                }
                .interactiveDismissDisabled(busy)
            }
        }
    }

    private func login(fa: DoubleAuthAnswer? = nil) async {
        guard !identifiant.isEmpty, !motdepasse.isEmpty else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            switch try await client.login(identifiant: identifiant.trimmingCharacters(in: .whitespaces), motdepasse: motdepasse, fa: fa) {
            case .ok:
                motdepasse = ""
                model.attach(client)
                client = EDClient()
            case .needsQCM:
                qcm = try await client.getQCM()
            }
        } catch {
            self.error = error.localizedDescription
            client = EDClient()
        }
    }

    private func answer(_ p: Proposition) async {
        busy = true
        do {
            let fa = try await client.answerQCM(p.raw)
            busy = false
            await login(fa: fa)
        } catch {
            busy = false
            self.error = error.localizedDescription
            client = EDClient()
        }
    }
}

private struct QCMBox: Identifiable {
    let qcm: QCM
    var id: String { qcm.question + qcm.propositions.map(\.raw).joined() }
}

/// Question de sécurité d'EcoleDirecte (nouvel appareil).
struct QCMSheet: View {
    let qcm: QCM
    let onPick: (Proposition) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(qcm.propositions) { p in
                        Button(p.label) { onPick(p) }
                            .foregroundStyle(.primary)
                    }
                } header: {
                    Text(qcm.question).font(.headline).foregroundStyle(.primary).textCase(nil)
                } footer: {
                    Text("EcoleDirecte demande une vérification d'identité lors d'une première connexion depuis cet appareil.")
                }
            }
            .navigationTitle("Question de sécurité")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Annuler") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }
}
