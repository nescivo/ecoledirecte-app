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

    func vieScolaire(eleveId: Int) async throws -> VieScolaire
    func carnet(eleveId: Int) async throws -> [Correspondance]
    /// `archive` : "" pour l'année en cours, "2024-2025" pour une année passée.
    func documents(archive: String) async throws -> DocumentsData
    /// Télécharge un fichier et renvoie son emplacement local (temporaire), pour l'aperçu et le partage.
    func download(_ f: FileRef) async throws -> URL
    /// Contenu des séances, jour par jour ("YYYY-MM-DD").
    func seances(eleveId: Int, days: [String]) async throws -> [String: [Seance]]
    func infos(eleveId: Int) async throws -> [PostIt]
    func manuels(eleveId: Int) async throws -> [Manuel]
    func formulaires(eleveId: Int) async throws -> [Formulaire]
    func menus() async throws -> [MenuSemaine]
    func espacesTravail(eleveId: Int) async throws -> [EspaceTravail]
    /// Cloud de l'élève (lecture seule). `folder` : identifiant du dossier, racine si nil.
    func cloud(eleveId: Int, folder: String?) async throws -> CloudNode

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
        try await serial { try await self.rawCall(path, query, body, auth) }
    }

    /// Exécute les appels l'un après l'autre (le jeton change à chaque réponse).
    private func serial<T>(_ op: @escaping @MainActor () async throws -> T) async throws -> T {
        let previous = tail
        let task = Task { @MainActor () async throws -> T in
            await previous?.value
            return try await op()
        }
        tail = Task { _ = try? await task.value }
        return try await task.value
    }

    private func request(_ path: String, _ query: String, _ body: [String: Any]) throws -> URLRequest {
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
        return req
    }

    private func rawCall(_ path: String, _ query: String, _ body: [String: Any], _ auth: Bool) async throws -> J {
        let (data, http) = try await send(try request(path, query, body))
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

    /// Cahier de textes d'un jour (devoirs et contenu des séances), mis en cache.
    private func cdtDay(_ eleveId: Int, _ date: String) async throws -> J {
        try await memo("devoirs:\(eleveId):\(date)") {
            try self.check(try await self.call("Eleves/\(eleveId)/cahierdetexte/\(date).awp", "verbe=get"))
        }
    }

    func devoirsDuJour(eleveId: Int, date: String) async throws -> [DevoirDetail] {
        let d = try await cdtDay(eleveId, date)
        return d["matieres"].array.compactMap { m in
            let a = m["aFaire"]
            guard !a.isNull else { return nil }
            return DevoirDetail(
                id: a["idDevoir"].int ?? m["id"].int ?? 0,
                matiere: m["matiere"].str,
                contenuHTML: ED.b64decode(a["contenu"].string),
                prof: m["nomProf"].string,
                interrogation: m["interrogation"].bool,
                files: FileRef.cdt(a["documents"])
            )
        }
    }

    func seances(eleveId: Int, days: [String]) async throws -> [String: [Seance]] {
        var out: [String: [Seance]] = [:]
        for date in days {
            let d: J
            do {
                d = try await cdtDay(eleveId, date)
            } catch let e as EDError where !e.isSessionExpired {
                out[date] = []
                continue
            }
            out[date] = d["matieres"].array.compactMap { m -> Seance? in
                // Contenu de séance de la matière ; à défaut, celui rattaché au devoir.
                let own = m["contenuDeSeance"]
                let c = (own["contenu"].string?.isEmpty == false || !own["documents"].array.isEmpty) ? own : m["aFaire"]["contenuDeSeance"]
                let html = ED.b64decode(c["contenu"].string)
                let files = FileRef.cdt(c["documents"])
                guard !HTML.plainText(html).isEmpty || !files.isEmpty else { return nil }
                return Seance(id: m["id"].int ?? 0, matiere: m["matiere"].str, prof: m["nomProf"].string, html: html, files: files)
            }
        }
        return out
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
            let files = d["files"].array.compactMap { f -> FileRef? in
                guard let id = f["id"].string else { return nil }
                return FileRef(fileId: id, kind: .pieceJointe, name: f["libelle"].string ?? f["name"].string ?? "Pièce jointe")
            }
            return MessageDetail(resume: r, html: ED.b64decode(d["content"].string), files: files)
        }
    }

    // MARK: Vie scolaire

    func vieScolaire(eleveId: Int) async throws -> VieScolaire {
        try await memo("vs:\(eleveId)") {
            VieScolaire(json: try self.check(try await self.call("eleves/\(eleveId)/viescolaire.awp", "verbe=get")))
        }
    }

    /// Carnet de correspondance : structure peu documentée, lue avec prudence.
    func carnet(eleveId: Int) async throws -> [Correspondance] {
        try await memo("carnet:\(eleveId)") {
            let d = try self.check(try await self.call("eleves/\(eleveId)/eleveCarnetCorrespondance.awp", "verbe=get"))
            return (d["correspondances"].array + d["suivis"].array).map { x -> Correspondance in
                let a = x["auteur"]
                let auteur = a["nom"].string != nil
                    ? [a["civilite"].str, a["prenom"].str, a["nom"].str].filter { !$0.isEmpty }.joined(separator: " ")
                    : (x["auteur"].string ?? x["par"].str)
                let decoded = ED.b64decode(x["contenu"].string)
                let html = !decoded.isEmpty ? decoded : (x["contenu"].string ?? x["commentaire"].str)
                return Correspondance(
                    id: x["id"].string ?? UUID().uuidString,
                    date: ED.day(x["date"].string ?? x["dateCreation"].string),
                    titre: x["libelle"].string ?? x["titre"].string ?? x["type"].string ?? "Correspondance",
                    auteur: auteur,
                    html: html
                )
            }
            .sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }
        }
    }

    // MARK: Documents

    func documents(archive: String) async throws -> DocumentsData {
        try await memo("docs:\(archive)") {
            let q = "verbe=get&archive=\(archive)"
            let d: J
            if self.account?.isParent == true {
                // Compte famille : familledocuments ; à défaut, la route des élèves.
                do {
                    d = try self.check(try await self.call("familledocuments.awp", q))
                } catch let e as EDError where !e.isSessionExpired {
                    d = try self.check(try await self.call("elevesDocuments.awp", q))
                }
            } else {
                d = try self.check(try await self.call("elevesDocuments.awp", q))
            }
            var out: DocumentsData = [:]
            for c in DocCategory.allCases { out[c] = d[c.rawValue].array.compactMap(EDDocument.init(json:)) }
            return out
        }
    }

    func download(_ f: FileRef) async throws -> URL {
        var q = "verbe=get&fichierId=\(f.fileId.addingPercentEncoding(withAllowedCharacters: .uriComponent) ?? "")"
        if let k = f.kind { q += "&leTypeDeFichier=\(k.rawValue)" }
        if let a = f.archive { q += "&archive=true&anneeArchive=\(a)" }
        let (data, http) = try await serial { () async throws -> (Data, HTTPURLResponse?) in
            // Requête construite dans la file : elle porte le dernier jeton.
            let r = try await self.send(try self.request("telechargement.awp", q, ["forceDownload": 0]))
            if let t = r.1?.value(forHTTPHeaderField: "x-token"), !t.isEmpty { self.token = t }
            return r
        }
        let type = http?.value(forHTTPHeaderField: "Content-Type") ?? ""
        // EcoleDirecte répond en JSON en cas d'erreur.
        if type.contains("json") || data.first == UInt8(ascii: "{"),
           let obj = try? JSONSerialization.jsonObject(with: data),
           let code = J(obj)["code"].int, code != 200 {
            try check(J(obj))
        }
        guard !data.isEmpty, (http?.statusCode ?? 200) < 400 else {
            throw EDError(code: http?.statusCode ?? 0, message: "Téléchargement impossible")
        }
        persist()
        return try LocalFiles.save(data, name: f.name, mimeType: type)
    }

    // MARK: Informations et ressources

    func infos(eleveId: Int) async throws -> [PostIt] {
        try await memo("infos:\(eleveId)") {
            let d = try self.check(try await self.call("E/\(eleveId)/timelineAccueilCommun.awp", "verbe=get"))
            return d["postits"].array.map { p -> PostIt in
                let a = p["auteur"]
                return PostIt(
                    id: p["id"].int ?? 0,
                    html: ED.b64decode(p["contenu"].string),
                    debut: p["dateDebut"].string ?? p["dateCreation"].str,
                    auteur: [a["civilite"].str, a["prenom"].str, a["particule"].str, a["nom"].str].filter { !$0.isEmpty }.joined(separator: " ")
                )
            }
        }
    }

    func manuels(eleveId: Int) async throws -> [Manuel] {
        try await memo("manuels:\(eleveId)") {
            try self.check(try await self.call("Eleves/\(eleveId)/manuelsNumeriques.awp", "verbe=get")).array.map { m -> Manuel in
                Manuel(
                    libelle: m["libelle"].str,
                    url: m["url"].string.flatMap { URL(string: $0) },
                    cover: m["urlCouverture"].string.flatMap { URL(string: $0) },
                    editeur: m["editeur"].str,
                    disciplines: m["disciplines"].array.compactMap { $0.string }
                )
            }
        }
    }

    func formulaires(eleveId: Int) async throws -> [Formulaire] {
        try await memo("forms:\(eleveId)") {
            let d = try self.check(try await self.call("edforms.awp", "verbe=get", body: ["anneeForms": ED.schoolYear(), "typeEntity": "E", "idEntity": eleveId]))
            return d.array.map { x -> Formulaire in
                let f = x["formulaire"]
                return Formulaire(
                    id: f["id"].int ?? 0,
                    titre: f["titre"].string ?? "Formulaire",
                    intro: HTML.plainText(ED.b64decode(f["introduction"].string)),
                    fini: ED.dateTime(x["participant"]["fini"].string),
                    questions: x["questions"].array.count
                )
            }
        }
    }

    func menus() async throws -> [MenuSemaine] {
        try await memo("menus") {
            try self.check(try await self.call("menusRestaurationScolaire.awp", "verbe=get")).array.map { w -> MenuSemaine in
                MenuSemaine(semaine: w["semaine"].int ?? 0, docs: w["doc"].array.compactMap { d -> FileRef? in
                    guard let id = d["id"].string else { return nil }
                    return FileRef(fileId: id, kind: .menu, name: d["libelle"].str)
                })
            }
        }
    }

    func espacesTravail(eleveId: Int) async throws -> [EspaceTravail] {
        try await memo("espaces:\(eleveId)") {
            try self.check(try await self.call("E/\(eleveId)/espacestravail.awp", "verbe=get")).array.map { w -> EspaceTravail in
                EspaceTravail(
                    id: w["id"].int ?? 0,
                    titre: w["titre"].str,
                    resume: HTML.plainText(ED.b64decode(w["resume"].string)),
                    nbMembres: w["nbMembres"].int ?? 0,
                    estMembre: w["estMembre"].bool,
                    creePar: w["creePar"].str
                )
            }
        }
    }

    func cloud(eleveId: Int, folder: String?) async throws -> CloudNode {
        try await memo("cloud:\(eleveId):\(folder ?? "")") {
            var q = "verbe=get"
            if let folder, let f = folder.addingPercentEncoding(withAllowedCharacters: .uriComponent) { q += "&idfolder=\(f)" }
            let d = try self.check(try await self.call("cloud/E/\(eleveId).awp", q))
            return CloudNode(json: d.array.first ?? d)
        }
    }
}

// MARK: - Fichiers téléchargés

enum LocalFiles {
    /// Enregistre le fichier dans un dossier temporaire (effacé par iOS), sous son nom d'origine.
    static func save(_ data: Data, name: String, mimeType: String) throws -> URL {
        let mime = mimeType.components(separatedBy: ";")[0].trimmingCharacters(in: .whitespaces)
        let ext = ["application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "application/zip": "zip", "text/plain": "txt"][mime]
        var file = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-").trimmingCharacters(in: .whitespaces)
        if file.isEmpty { file = "Document" }
        if let ext, URL(fileURLWithPath: file).pathExtension.isEmpty { file += ".\(ext)" }
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("Documents", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(file)
        try data.write(to: url, options: .completeFileProtection)
        return url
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
