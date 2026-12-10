import Foundation
import Security

// Client de l'API EcoleDirecte (non officielle, documentée par la communauté :
// https://github.com/EduWireApps/ecoledirecte-api-docs). Portage de web/src/api/ed.ts.

enum LoginResult { case ok, needsQCM }

struct EDError: LocalizedError {
    let code: Int
    let message: String
    var errorDescription: String? { message }
    var isSessionExpired: Bool { code == 520 || code == 525 }
    /// Erreur de réseau / de session (et non un refus d'EcoleDirecte pour ce compte).
    var isTransient: Bool { isSessionExpired || [0, 502, 503, 504].contains(code) }
}

/// Ce que l'app attend d'une source de données : EcoleDirecte ou le compte démo.
@MainActor
protocol SchoolService: AnyObject {
    var account: Account? { get }
    var isDemo: Bool { get }
    var onExpired: (() -> Void)? { get set }

    func login(identifiant: String, motdepasse: String, fa: DoubleAuthAnswer?) async throws -> LoginResult
    func getQCM() async throws -> QCM
    func answerQCM(_ raw: String) async throws -> DoubleAuthAnswer

    func notes(eleveId: Int) async throws -> NotesData
    func emploiDuTemps(eleveId: Int, debut: Date, fin: Date) async throws -> [Cours]
    /// Devoirs à venir, triés par date.
    func devoirs(eleveId: Int) async throws -> [DevoirResume]
    func devoirsDuJour(eleveId: Int, date: String) async throws -> [DevoirDetail]
    func setDevoirFait(eleveId: Int, idDevoir: Int, fait: Bool) async throws

    func messages() async throws -> Inbox
    func message(_ m: MessageResume) async throws -> MessageDetail

    func clearCache()
    func forgetSession()
}

extension SchoolService {
    /// Boîtes de réception : élève → la sienne ; parent → famille + chaque enfant
    /// (EcoleDirecte permet aux parents de lire celles de leurs enfants), pour savoir à qui chaque message est adressé.
    func mailboxes() -> [Mailbox] {
        guard let a = account else { return [] }
        if !a.isParent {
            return [Mailbox(key: "E\(a.id)", base: "eleves/\(a.id)", label: a.prenom, kind: .eleve, eleveId: a.id)]
        }
        return [Mailbox(key: "F", base: "familles/\(a.id)", label: "Famille", kind: .famille, eleveId: nil)]
            + a.students.map { Mailbox(key: "E\($0.id)", base: "eleves/\($0.id)", label: $0.prenom, kind: .eleve, eleveId: $0.id) }
    }

    /// Texte brut d'un message, pour la recherche. Uniquement s'il est déjà lu :
    /// récupérer un message non lu le marquerait comme lu chez EcoleDirecte.
    func messageText(_ m: MessageResume) async -> String? {
        guard m.read, let d = try? await message(m) else { return nil }
        return HTML.plainText(d.html)
    }
}

@MainActor
final class EDClient: SchoolService {
    static let base = "https://api.ecoledirecte.com/v3"
    static let version = "8.1.0"
    static let userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

    private(set) var account: Account?
    private var accountJSON: Data?
    let isDemo = false
    var onExpired: (() -> Void)?

    private var token = ""
    /// Second jeton (en-tête "2FA-Token"), à renvoyer à chaque appel.
    private var twofaToken = ""
    private var uuid = ""
    private var gtk = ""
    /// Cookies de l'étape GTK, renvoyés tels quels (EcoleDirecte les efface au login : on ne les met pas à jour).
    private var cookies: [[String]] = []

    /// Le jeton change à chaque réponse : les appels sont faits l'un après l'autre.
    private var tail: Task<Void, Never>?
    private var cache: [String: Task<Any, Error>] = [:]
    private var readKeys = Set<String>()

    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieAcceptPolicy = .never
        c.httpShouldSetCookies = false
        c.httpCookieStorage = nil
        c.urlCache = nil
        c.timeoutIntervalForRequest = 30
        return URLSession(configuration: c)
    }()

    init() {}

    // MARK: Session (Trousseau iOS ; jamais le mot de passe)

    private struct Saved: Codable {
        let token: String
        let twofaToken: String
        let uuid: String
        let gtk: String
        let cookies: [[String]]
        let account: Data
    }

    static func restore() -> EDClient? {
        guard let data = Keychain.read(),
              let s = try? JSONDecoder().decode(Saved.self, from: data),
              let obj = try? JSONSerialization.jsonObject(with: s.account) else { return nil }
        let c = EDClient()
        c.token = s.token
        c.twofaToken = s.twofaToken
        c.uuid = s.uuid
        c.gtk = s.gtk
        c.cookies = s.cookies
        c.accountJSON = s.account
        c.account = Account(json: J(obj))
        return c
    }

    private func persist() {
        guard let accountJSON else { return }
        let s = Saved(token: token, twofaToken: twofaToken, uuid: uuid, gtk: gtk, cookies: cookies, account: accountJSON)
        if let d = try? JSONEncoder().encode(s) { Keychain.save(d) }
    }

    func forgetSession() { Keychain.delete() }

    func clearCache() { cache.removeAll() }

    private func memo<T>(_ key: String, _ fn: @escaping () async throws -> T) async throws -> T {
        if let t = cache[key], let v = try await t.value as? T { return v }
        let t = Task<Any, Error> { try await fn() }
        cache[key] = t
        do {
            guard let v = try await t.value as? T else { throw EDError(code: 0, message: "Réponse inattendue") }
            return v
        } catch {
            cache[key] = nil
            throw error
        }
    }

    // MARK: Réseau

    private var cookieHeader: String { cookies.filter { $0.count == 2 }.map { "\($0[0])=\($0[1])" }.joined(separator: "; ") }

    private func send(_ req: URLRequest) async throws -> (Data, HTTPURLResponse?) {
        do {
            let (data, resp) = try await session.data(for: req)
            return (data, resp as? HTTPURLResponse)
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw EDError(code: 0, message: "Connexion impossible. Vérifiez l'accès à Internet.")
        }
    }

    private func ensureGtk() async throws {
        if !gtk.isEmpty { return }
        guard let url = URL(string: "\(Self.base)/login.awp?gtk=1&v=\(Self.version)") else { return }
        var req = URLRequest(url: url)
        req.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        let (_, http) = try await send(req)
        guard let http else { throw EDError(code: 0, message: "Impossible de contacter EcoleDirecte") }
        var fields: [String: String] = [:]
        for (k, v) in http.allHeaderFields {
            if let k = k as? String, let v = v as? String { fields[k] = v }
        }
        let parsed = HTTPCookie.cookies(withResponseHeaderFields: fields, for: url)
        cookies = parsed.filter { !$0.value.isEmpty && $0.value != "deleted" }.map { [$0.name, $0.value] }
        gtk = parsed.first { $0.name == "GTK" }?.value ?? ""
    }

    /// `auth` = étape de connexion : on n'utilise alors que les jetons de la réponse précédente.
    private func call(_ path: String, _ query: String = "", body: [String: Any] = [:], auth: Bool = false) async throws -> J {
        let previous = tail
        let task = Task { @MainActor () async throws -> J in
            await previous?.value
            return try await self.rawCall(path, query, body, auth)
        }
        tail = Task { _ = try? await task.value }
        return try await task.value
    }

    private func rawCall(_ path: String, _ query: String, _ body: [String: Any], _ auth: Bool) async throws -> J {
        let q = (query.isEmpty ? "" : query + "&") + "v=\(Self.version)"
        guard let url = URL(string: "\(Self.base)/\(path)?\(q)") else { throw EDError(code: 0, message: "Adresse invalide") }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        if !token.isEmpty { req.setValue(token, forHTTPHeaderField: "X-Token") }
        if !gtk.isEmpty { req.setValue(gtk, forHTTPHeaderField: "X-Gtk") }
        if !cookies.isEmpty { req.setValue(cookieHeader, forHTTPHeaderField: "Cookie") }
        if !twofaToken.isEmpty { req.setValue(twofaToken, forHTTPHeaderField: "2FA-Token") }
        // Le JSON entier est encodé une seule fois (les valeurs, mot de passe compris, restent brutes dedans).
        let json = try JSONSerialization.data(withJSONObject: body, options: [.withoutEscapingSlashes])
        let encoded = String(decoding: json, as: UTF8.self).addingPercentEncoding(withAllowedCharacters: .uriComponent) ?? ""
        req.httpBody = Data(("data=" + encoded).utf8)

        let (data, http) = try await send(req)
        let headerTwofa = http?.value(forHTTPHeaderField: "2fa-token")
        let headerToken = http?.value(forHTTPHeaderField: "x-token")
        if auth {
            twofaToken = headerTwofa ?? ""
            token = headerToken ?? ""
        } else {
            if let headerTwofa, !headerTwofa.isEmpty { twofaToken = headerTwofa }
            if let headerToken, !headerToken.isEmpty { token = headerToken }
        }
        let status = http?.statusCode ?? 0
        guard let obj = try? JSONSerialization.jsonObject(with: data) else {
            throw EDError(code: status, message: "Réponse invalide d'EcoleDirecte (HTTP \(status))")
        }
        let j = J(obj)
        let code = j["code"].int ?? 0
        if let t = j["token"].string, !t.isEmpty, !auth || (code == 200 && token.isEmpty) { token = t }
        if !auth { persist() }
        return j
    }

    @discardableResult
    private func check(_ j: J) throws -> J {
        let code = j["code"].int ?? 0
        guard code == 200 else {
            if code == 520 || code == 525 {
                forgetSession()
                let expired = onExpired
                Task { @MainActor in expired?() }
                throw EDError(code: code, message: "Session expirée. Veuillez vous reconnecter.")
            }
            let msg = j["message"].str
            throw EDError(code: code, message: msg.isEmpty ? "Erreur EcoleDirecte \(code)" : msg)
        }
        return j["data"]
    }

    // MARK: Connexion

    func login(identifiant: String, motdepasse: String, fa: DoubleAuthAnswer?) async throws -> LoginResult {
        try await ensureGtk()
        if uuid.isEmpty { uuid = UUID().uuidString.lowercased() }
        var body: [String: Any] = [
            "isReLogin": false,
            "identifiant": identifiant,
            "motdepasse": motdepasse,
            "sesouvenirdemoi": false,
            "uuid": uuid,
            "fa": [Any](),
        ]
        // Après la question de sécurité, cn/cv vont directement dans le corps.
        if let fa {
            body["cn"] = fa.cn
            body["cv"] = fa.cv
        }
        let j = try await call("login.awp", body: body, auth: true)
        if j["code"].int == 250 { return .needsQCM }
        let data = try check(j)
        guard let raw = (data["accounts"].raw as? [Any])?.first else { throw EDError(code: 0, message: "Aucun compte trouvé") }
        accountJSON = try? JSONSerialization.data(withJSONObject: raw)
        account = Account(json: J(raw))
        persist()
        return .ok
    }

    func getQCM() async throws -> QCM {
        let d = try check(try await call("connexion/doubleauth.awp", "verbe=get", auth: true))
        let props = d["propositions"].array.compactMap { $0.string }.map { Proposition(raw: $0, label: ED.b64decode($0)) }
        return QCM(question: ED.b64decode(d["question"].string), propositions: props)
    }

    func answerQCM(_ raw: String) async throws -> DoubleAuthAnswer {
        let d = try check(try await call("connexion/doubleauth.awp", "verbe=post", body: ["choix": raw], auth: true))
        return DoubleAuthAnswer(cn: d["cn"].str, cv: d["cv"].str)
    }

    // MARK: Données

    func notes(eleveId: Int) async throws -> NotesData {
        try await memo("notes:\(eleveId)") {
            NotesData(json: try self.check(try await self.call("eleves/\(eleveId)/notes.awp", "verbe=get", body: ["anneeScolaire": ""])))
        }
    }

    func emploiDuTemps(eleveId: Int, debut: Date, fin: Date) async throws -> [Cours] {
        try await memo("edt:\(eleveId):\(ED.iso(debut)):\(ED.iso(fin))") {
            let d = try self.check(try await self.call("E/\(eleveId)/emploidutemps.awp", "verbe=get", body: [
                "dateDebut": ED.iso(debut), "dateFin": ED.iso(fin), "avecTrous": false,
            ]))
            return d.array.compactMap(Cours.init(json:)).sorted { $0.start < $1.start }
        }
    }

    func devoirs(eleveId: Int) async throws -> [DevoirResume] {
        try await memo("devoirs:\(eleveId)") {
            let d = try self.check(try await self.call("Eleves/\(eleveId)/cahierdetexte.awp", "verbe=get"))
            return d.dict
                .flatMap { date, list in list.array.map { DevoirResume(json: $0, date: date) } }
                .sorted { ($0.date, $0.matiere) < ($1.date, $1.matiere) }
        }
    }

    func devoirsDuJour(eleveId: Int, date: String) async throws -> [DevoirDetail] {
        try await memo("devoirs:\(eleveId):\(date)") {
            let d = try self.check(try await self.call("Eleves/\(eleveId)/cahierdetexte/\(date).awp", "verbe=get"))
            return d["matieres"].array.compactMap { m in
                let a = m["aFaire"]
                guard !a.isNull else { return nil }
                return DevoirDetail(
                    id: a["idDevoir"].int ?? m["id"].int ?? 0,
                    matiere: m["matiere"].str,
                    contenuHTML: ED.b64decode(a["contenu"].string),
                    prof: m["nomProf"].string,
                    interrogation: m["interrogation"].bool
                )
            }
        }
    }

    func setDevoirFait(eleveId: Int, idDevoir: Int, fait: Bool) async throws {
        try check(try await call("Eleves/\(eleveId)/cahierdetexte.awp", "verbe=put", body: [
            "idDevoirsEffectues": fait ? [idDevoir] : [Int](),
            "idDevoirsNonEffectues": fait ? [Int]() : [idDevoir],
        ]))
        cache = cache.filter { !$0.key.hasPrefix("devoirs:\(eleveId)") }
    }

    func messages() async throws -> Inbox {
        var inbox: Inbox = try await memo("messages") {
            let boxes = self.mailboxes()
            var items: [MessageResume] = []
            var unavailable: [String] = []
            for box in boxes {
                do {
                    items += try await self.fetchBox(box)
                } catch {
                    // La boîte famille (ou élève) est indispensable ; celles des enfants sont facultatives.
                    if box.kind == .famille || boxes.count == 1 { throw error }
                    unavailable.append(box.label)
                }
            }
            items.sort { $0.date > $1.date }
            return Inbox(items: items, boxes: boxes, unavailable: unavailable)
        }
        for i in inbox.items.indices where readKeys.contains(inbox.items[i].id) { inbox.items[i].read = true }
        return inbox
    }

    private func fetchBox(_ box: Mailbox) async throws -> [MessageResume] {
        let q = "verbe=get&typeRecuperation=received&orderBy=date&order=desc&page=0&itemsPerPage=50&onlyRead=&query=&idClasseur=0"
        let d = try check(try await call("\(box.base)/messages.awp", q, body: ["anneeMessages": ED.schoolYear()]))
        return d["messages"]["received"].array.compactMap { MessageResume(json: $0, box: box.key) }
    }

    func message(_ m: MessageResume) async throws -> MessageDetail {
        let boxes = mailboxes()
        guard let box = boxes.first(where: { $0.key == m.box }) ?? boxes.first else { throw EDError(code: 0, message: "Boîte introuvable") }
        return try await memo("message:\(m.id)") {
            let d = try self.check(try await self.call("\(box.base)/messages/\(m.messageId).awp", "verbe=get&mode=destinataire", body: [
                "anneeMessages": ED.schoolYear(),
            ]))
            // Ouvrir un message le marque comme lu chez EcoleDirecte.
            self.readKeys.insert(m.id)
            var r = m
            r.read = true
            return MessageDetail(resume: r, html: ED.b64decode(d["content"].string), filesCount: d["files"].array.count)
        }
    }
}

// MARK: - Trousseau

enum Keychain {
    private static let service = "MonEcole.session"
    private static let accountKey = "ecoledirecte"

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: accountKey]
    }

    static func save(_ data: Data) {
        let attrs: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(query as CFDictionary, attrs as CFDictionary) == errSecItemNotFound {
            SecItemAdd(query.merging(attrs) { $1 } as CFDictionary, nil)
        }
    }

    static func read() -> Data? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
        return out as? Data
    }

    static func delete() { SecItemDelete(query as CFDictionary) }
}
