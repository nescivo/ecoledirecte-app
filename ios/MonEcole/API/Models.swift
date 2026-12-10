import Foundation

struct Student: Identifiable, Hashable {
    let id: Int
    let prenom: String
    let nom: String
    let classe: String?

    var fullName: String { "\(prenom) \(nom)" }
}

struct Account {
    let id: Int
    let typeCompte: String // "E" = élève, "1" = parent/famille
    let prenom: String
    let nom: String
    let etablissement: String?
    let students: [Student]

    var isParent: Bool { typeCompte != "E" }
}

extension Account {
    init(json a: J) {
        id = a["id"].int ?? 0
        typeCompte = a["typeCompte"].str
        prenom = a["prenom"].str
        nom = a["nom"].str
        etablissement = a["nomEtablissement"].string ?? a["profile"]["nomEtablissement"].string
        if typeCompte == "E" {
            students = [Student(id: id, prenom: prenom, nom: nom, classe: a["profile"]["classe"]["libelle"].string)]
        } else {
            students = a["profile"]["eleves"].array.map {
                Student(id: $0["id"].int ?? 0, prenom: $0["prenom"].str, nom: $0["nom"].str, classe: $0["classe"]["libelle"].string)
            }
        }
    }
}

// MARK: - Double authentification

struct Proposition: Identifiable, Hashable {
    let raw: String // telle que reçue (base64), à renvoyer telle quelle
    let label: String
    var id: String { raw }
}

struct QCM {
    let question: String
    let propositions: [Proposition]
}

struct DoubleAuthAnswer: Codable, Hashable {
    let cn: String
    let cv: String
}

// MARK: - Notes

struct Note: Identifiable, Hashable {
    let id: Int
    let devoir: String
    let codePeriode: String
    let codeMatiere: String
    let matiere: String
    let valeur: String // "15,5", "Abs", "Disp"…
    let noteSur: String
    let coef: String
    let date: Date?
    let dateSaisie: Date?
    let nonSignificatif: Bool
    let moyenneClasse: String?

    /// Note ramenée sur 20 (nil si absence, dispense…).
    var on20: Double? {
        guard let v = ED.number(valeur), let s = ED.number(noteSur), s > 0 else { return nil }
        return v / s * 20
    }

    var coefValue: Double { ED.number(coef) ?? 1 }

    var classOn20: Double? {
        guard let v = ED.number(moyenneClasse), let s = ED.number(noteSur), s > 0 else { return nil }
        return v / s * 20
    }

    var isRecent: Bool {
        guard let d = dateSaisie ?? date else { return false }
        return Date.now.timeIntervalSince(d) < 7 * 86_400
    }
}

extension Note {
    init(json n: J) {
        id = n["id"].int ?? 0
        devoir = n["devoir"].str
        codePeriode = n["codePeriode"].str
        codeMatiere = n["codeMatiere"].str
        matiere = n["libelleMatiere"].str
        valeur = n["valeur"].str.trimmingCharacters(in: .whitespaces)
        noteSur = n["noteSur"].string ?? "20"
        coef = n["coef"].string ?? "1"
        date = ED.day(n["date"].string)
        dateSaisie = ED.day(n["dateSaisie"].string)
        nonSignificatif = n["nonSignificatif"].bool
        moyenneClasse = n["moyenneClasse"].string
    }
}

struct Discipline: Hashable {
    let code: String
    let nom: String
    let moyenne: Double?
    let coef: Double
}

struct Periode: Identifiable, Hashable {
    let id: String
    let nom: String
    let annuel: Bool
    let debut: Date?
    let fin: Date?
    let moyenneGenerale: Double?
    let disciplines: [Discipline]
}

extension Periode {
    init(json p: J) {
        id = p["idPeriode"].str
        nom = p["periode"].str
        annuel = p["annuel"].bool
        debut = ED.day(p["dateDebut"].string)
        fin = ED.day(p["dateFin"].string)
        let e = p["ensembleMatieres"]
        moyenneGenerale = ED.number(e["moyenneGenerale"].string)
        disciplines = e["disciplines"].array
            .filter { !$0["groupeMatiere"].bool }
            .map { Discipline(code: $0["codeMatiere"].str, nom: $0["discipline"].str, moyenne: ED.number($0["moyenne"].string), coef: $0["coef"].double ?? 1) }
    }
}

struct NotesData {
    let notes: [Note]
    let periodes: [Periode]
}

extension NotesData {
    init(json d: J) {
        notes = d["notes"].array.map(Note.init(json:))
        periodes = d["periodes"].array.map(Periode.init(json:))
    }

    /// Moyenne pondérée sur 20 d'une liste de notes.
    static func moyenne(_ notes: [Note]) -> Double? {
        var total = 0.0, coefs = 0.0
        for n in notes where !n.nonSignificatif {
            guard let v = n.on20 else { continue }
            total += v * n.coefValue
            coefs += n.coefValue
        }
        return coefs > 0 ? total / coefs : nil
    }

    /// Période en cours (selon les dates), sinon la dernière qui a des notes.
    func currentPeriode(now: Date = .now) -> Periode? {
        let list = periodes.filter { !$0.annuel }
        if let p = list.first(where: { p in
            guard let d = p.debut, let f = p.fin else { return false }
            return d <= now && now <= ED.addDays(f, 1)
        }) { return p }
        return list.last(where: { p in notes.contains { $0.codePeriode == p.id } }) ?? list.first
    }
}

// MARK: - Emploi du temps

struct Cours: Identifiable, Hashable {
    let id: Int
    let matiere: String
    let start: Date
    let end: Date
    let color: String
    let prof: String
    let salle: String
    let annule: Bool
    let modifie: Bool
}

extension Cours {
    init?(json c: J) {
        guard let s = ED.dateTime(c["start_date"].string), let e = ED.dateTime(c["end_date"].string) else { return nil }
        id = c["id"].int ?? Int(s.timeIntervalSince1970)
        let m = c["matiere"].str
        matiere = m.isEmpty ? c["text"].str : m
        start = s
        end = e
        color = c["color"].str
        prof = c["prof"].str
        salle = c["salle"].str
        annule = c["isAnnule"].bool
        modifie = c["isModifie"].bool
    }
}

// MARK: - Devoirs

struct DevoirResume: Identifiable, Hashable {
    let id: Int // idDevoir
    let matiere: String
    let codeMatiere: String
    let date: String // "YYYY-MM-DD", jour où c'est à rendre
    let donneLe: String
    var effectue: Bool
    let interrogation: Bool

    var day: Date? { ED.day(date) }
}

extension DevoirResume {
    init(json d: J, date: String) {
        id = d["idDevoir"].int ?? 0
        matiere = d["matiere"].str
        codeMatiere = d["codeMatiere"].str
        self.date = date
        donneLe = d["donneLe"].str
        effectue = d["effectue"].bool
        interrogation = d["interrogation"].bool
    }
}

struct DevoirDetail: Identifiable, Hashable {
    let id: Int // idDevoir
    let matiere: String
    let contenuHTML: String
    let prof: String?
    let interrogation: Bool
}

// MARK: - Messagerie

struct Mailbox: Identifiable, Hashable {
    enum Kind: Hashable { case famille, eleve }
    let key: String
    let base: String
    let label: String
    let kind: Kind
    let eleveId: Int?
    var id: String { key }
}

struct MessageResume: Identifiable, Hashable {
    let messageId: Int
    let box: String // Mailbox.key
    let subject: String
    let date: Date
    var read: Bool
    let sender: String
    let hasFiles: Bool

    var id: String { "\(box):\(messageId)" }
}

extension MessageResume {
    init?(json m: J, box: String) {
        guard let id = m["id"].int else { return nil }
        messageId = id
        self.box = box
        subject = m["subject"].str
        date = ED.dateTime(m["date"].string) ?? .distantPast
        read = m["read"].bool
        let from = m["from"]
        let name = from["name"].str
        let composed = [from["prenom"].str, from["nom"].str].filter { !$0.isEmpty }.joined(separator: " ")
        sender = !name.isEmpty ? name : (!composed.isEmpty ? composed : "Expéditeur inconnu")
        hasFiles = !m["files"].array.isEmpty
    }
}

struct MessageDetail: Hashable {
    let resume: MessageResume
    let html: String
    let filesCount: Int
}

struct Inbox {
    var items: [MessageResume]
    let boxes: [Mailbox]
    /// Boîtes des enfants qu'EcoleDirecte n'a pas laissé lire.
    let unavailable: [String]
}
