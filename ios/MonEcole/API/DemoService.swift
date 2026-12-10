import Foundation

// Compte démo : un parent fictif avec deux enfants et une année complète de données,
// générées sur l'appareil (aucun appel réseau), de façon déterministe et relative à la date du jour.

/// Générateur pseudo-aléatoire déterministe (mulberry32).
private struct RNG {
    var state: UInt32
    init(_ seed: Int) { state = UInt32(truncatingIfNeeded: seed) }
    mutating func next() -> Double {
        state = state &+ 0x6D2B_79F5
        var t = (state ^ (state >> 15)) &* (1 | state)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Double(t ^ (t >> 14)) / 4_294_967_296
    }
    mutating func pick<T>(_ a: [T]) -> T { a[min(a.count - 1, Int(next() * Double(a.count)))] }
}

private func hash(_ s: String) -> Int {
    var h: Int32 = 7
    for u in s.utf16 { h = h &* 31 &+ Int32(u) }
    return Int(h)
}

private struct Subject {
    let code: String, libelle: String, color: String, prof: String, coef: Double
    let devoirs: [String], evals: [String]
}

private let SUBJECTS: [Subject] = [
    Subject(code: "FRANC", libelle: "Français", color: "#6366f1", prof: "Mme Lefèvre", coef: 4, devoirs: ["Lire le chapitre {n} du roman et noter trois citations.", "Rédiger un paragraphe argumenté (15 lignes) sur le thème vu en classe.", "Apprendre la leçon sur les propositions subordonnées.", "Exercices {n} et {m} page {p} (conjugaison)."], evals: ["Dictée", "Rédaction", "Lecture analytique", "Contrôle de grammaire", "Récitation"]),
    Subject(code: "MATHS", libelle: "Mathématiques", color: "#0ea5e9", prof: "M. Martin", coef: 4, devoirs: ["Exercices {n}, {m} et {q} page {p}.", "Apprendre les propriétés du chapitre sur les fonctions.", "Terminer la fiche d’exercices sur les équations.", "Revoir le théorème de Pythagore et sa réciproque."], evals: ["Contrôle — fractions", "Interrogation — calcul littéral", "Devoir maison", "Contrôle — géométrie", "Évaluation — équations"]),
    Subject(code: "HG", libelle: "Histoire-Géographie", color: "#f59e0b", prof: "Mme Roy", coef: 3, devoirs: ["Apprendre les repères chronologiques du chapitre.", "Compléter le croquis de la page {p}.", "Réviser la leçon pour l’interrogation.", "Préparer l’exposé en groupe (5 minutes)."], evals: ["Contrôle — la Révolution", "Croquis", "Interrogation — repères", "Étude de document"]),
    Subject(code: "ANG", libelle: "Anglais LV1", color: "#ec4899", prof: "Mrs Clarke", coef: 3, devoirs: ["Learn the vocabulary list (p. {p}).", "Write a short email to a pen friend (80 words).", "Revise the past simple: irregular verbs.", "Workbook exercises {n} and {m}."], evals: ["Vocabulary test", "Oral presentation", "Listening test", "Written test"]),
    Subject(code: "ESP", libelle: "Espagnol LV2", color: "#ef4444", prof: "Sra. García", coef: 2, devoirs: ["Aprender el vocabulario de la unidad {n}.", "Conjuguer les verbes au présent (fiche).", "Préparer une courte présentation orale."], evals: ["Control de vocabulario", "Expression orale", "Compréhension écrite"]),
    Subject(code: "SVT", libelle: "SVT", color: "#22c55e", prof: "M. Petit", coef: 2, devoirs: ["Terminer le schéma légendé de la cellule.", "Apprendre le bilan du chapitre {n}.", "Exercice {n} page {p}."], evals: ["Contrôle — la cellule", "TP noté", "Interrogation"]),
    Subject(code: "PC", libelle: "Physique-Chimie", color: "#14b8a6", prof: "Mme Dubois", coef: 2, devoirs: ["Revoir la loi d’Ohm et les unités.", "Compte rendu du TP à rendre.", "Exercices {n} et {m} page {p}."], evals: ["Contrôle — circuits électriques", "Compte rendu de TP", "Interrogation — atomes"]),
    Subject(code: "TECH", libelle: "Technologie", color: "#a855f7", prof: "M. Bernard", coef: 1, devoirs: ["Finir le diaporama du projet.", "Répondre au questionnaire en ligne."], evals: ["Projet", "Évaluation — algorithmique"]),
    Subject(code: "EPS", libelle: "EPS", color: "#84cc16", prof: "M. Garnier", coef: 2, devoirs: ["Prévoir une tenue de sport et une bouteille d’eau."], evals: ["Course de demi-fond", "Badminton", "Gymnastique"]),
    Subject(code: "ARTS", libelle: "Arts plastiques", color: "#f97316", prof: "Mme Moreau", coef: 1, devoirs: ["Apporter le matériel de peinture.", "Terminer la production commencée en classe."], evals: ["Production plastique", "Carnet de croquis"]),
    Subject(code: "MUS", libelle: "Éducation musicale", color: "#d946ef", prof: "M. Lambert", coef: 1, devoirs: ["Apprendre le chant (couplets 1 et 2)."], evals: ["Chant", "Écoute commentée"]),
]
private let SUB = Dictionary(uniqueKeysWithValues: SUBJECTS.map { ($0.code, $0) })

private typealias Slot = (start: String, end: String, code: String, salle: String)

private struct Child {
    let id: Int, prenom: String, nom: String, classe: String
    let level: [String: Double]
    /// jour (2 = lundi … 6 = vendredi, comme Calendar.weekday) -> créneaux
    let week: [Int: [Slot]]
}

private let CHILDREN: [Child] = [
    Child(id: 1001, prenom: "Léo", nom: "Martin", classe: "4e B",
          level: ["FRANC": 13.2, "MATHS": 16.4, "HG": 12.1, "ANG": 15.6, "ESP": 10.4, "SVT": 14, "PC": 11.2, "TECH": 15.5, "EPS": 15, "ARTS": 16.8, "MUS": 14],
          week: [
              2: [("08:00", "09:00", "TECH", "C07"), ("09:00", "10:00", "MATHS", "B12"), ("10:15", "11:15", "FRANC", "B04"), ("11:15", "12:15", "ANG", "B10"), ("13:45", "14:45", "HG", "A03"), ("14:45", "15:45", "SVT", "Labo 1")],
              3: [("08:00", "10:00", "EPS", "Gymnase"), ("10:15", "11:15", "MATHS", "B12"), ("11:15", "12:15", "ESP", "B08"), ("13:45", "14:45", "FRANC", "B04"), ("14:45", "15:45", "PC", "Labo 2"), ("16:00", "17:00", "MUS", "Salle de musique")],
              4: [("08:00", "09:00", "ANG", "B10"), ("09:00", "10:00", "HG", "A03"), ("10:15", "11:15", "MATHS", "B12"), ("11:15", "12:15", "FRANC", "B04")],
              5: [("08:00", "09:00", "PC", "Labo 2"), ("09:00", "10:00", "ESP", "B08"), ("10:15", "11:15", "SVT", "Labo 1"), ("11:15", "12:15", "MATHS", "B12"), ("13:45", "15:45", "ARTS", "Arts"), ("16:00", "17:00", "HG", "A03")],
              6: [("08:00", "09:00", "FRANC", "B04"), ("09:00", "10:00", "ANG", "B10"), ("10:15", "11:15", "TECH", "C07"), ("11:15", "12:15", "ESP", "B08"), ("13:45", "15:45", "EPS", "Stade"), ("16:00", "17:00", "HG", "A03")],
          ]),
    Child(id: 1002, prenom: "Zoé", nom: "Martin", classe: "6e A",
          level: ["FRANC": 16.3, "MATHS": 12.6, "HG": 15.4, "ANG": 17.1, "SVT": 15.2, "PC": 13.3, "TECH": 13, "EPS": 13.5, "ARTS": 17.5, "MUS": 16.2],
          week: [
              2: [("08:00", "09:00", "FRANC", "A01"), ("09:00", "10:00", "ANG", "B10"), ("10:15", "11:15", "MATHS", "B11"), ("11:15", "12:15", "SVT", "Labo 1"), ("13:45", "15:45", "EPS", "Gymnase")],
              3: [("08:00", "09:00", "MATHS", "B11"), ("09:00", "10:00", "HG", "A02"), ("10:15", "11:15", "FRANC", "A01"), ("11:15", "12:15", "MUS", "Salle de musique"), ("13:45", "14:45", "TECH", "C07"), ("14:45", "15:45", "ANG", "B10")],
              4: [("08:00", "09:00", "HG", "A02"), ("09:00", "10:00", "MATHS", "B11"), ("10:15", "12:15", "ARTS", "Arts")],
              5: [("08:00", "09:00", "ANG", "B10"), ("09:00", "10:00", "FRANC", "A01"), ("10:15", "11:15", "PC", "Labo 2"), ("11:15", "12:15", "MATHS", "B11"), ("13:45", "14:45", "HG", "A02"), ("14:45", "15:45", "SVT", "Labo 1")],
              6: [("08:00", "09:00", "MATHS", "B11"), ("09:00", "10:00", "FRANC", "A01"), ("10:15", "11:15", "ANG", "B10"), ("11:15", "12:15", "TECH", "C07"), ("13:45", "15:45", "EPS", "Stade")],
          ]),
]

private struct DemoMessage { let box: String, from: String, subject: String, daysAgo: Int, hour: String, read: Bool, body: String }

private let MESSAGES: [DemoMessage] = [
    DemoMessage(box: "E1001", from: "Mme Lefèvre", subject: "Sortie au musée jeudi prochain", daysAgo: 0, hour: "08:12", read: false, body: "<p>Bonjour Léo,</p><p>La classe de 4e B se rendra au musée des Beaux-Arts <strong>jeudi prochain</strong>. Départ à 8 h 30 devant le collège, retour vers 16 h.</p><p>Pense à rapporter l’autorisation signée avant lundi et à prévoir un pique-nique.</p><p>Mme Lefèvre</p>"),
    DemoMessage(box: "F", from: "Vie scolaire", subject: "Réunion parents-professeurs", daysAgo: 1, hour: "17:02", read: false, body: "<p>Madame, Monsieur,</p><p>Les rencontres parents-professeurs auront lieu <strong>mardi et jeudi prochains</strong>, de 16 h 30 à 19 h 30. Les créneaux sont à réserver dans l’espace « Rendez-vous ».</p><p>La Vie scolaire</p>"),
    DemoMessage(box: "E1002", from: "Mme Moreau", subject: "Matériel pour l’atelier peinture", daysAgo: 1, hour: "12:40", read: false, body: "<p>Bonjour Zoé,</p><p>Pour l’atelier de mercredi, apporte une blouse ou un vieux tee-shirt, ainsi que tes pinceaux.</p><p>Mme Moreau</p>"),
    DemoMessage(box: "E1001", from: "M. Martin", subject: "Calculatrice obligatoire demain", daysAgo: 2, hour: "19:45", read: true, body: "<p>Bonsoir,</p><p>La calculatrice sera indispensable pour le contrôle de demain. Pensez à vérifier les piles !</p><p>M. Martin</p>"),
    DemoMessage(box: "F", from: "Administration", subject: "Photos de classe", daysAgo: 4, hour: "10:40", read: true, body: "<p>Bonjour,</p><p>Les photos de classe seront prises la semaine prochaine. Les bons de commande seront remis aux élèves.</p><p>L’administration</p>"),
    DemoMessage(box: "E1002", from: "Mrs Clarke", subject: "Well done on your presentation!", daysAgo: 5, hour: "16:15", read: true, body: "<p>Dear Zoé,</p><p>Your presentation about your favourite animal was excellent. Keep up the good work!</p><p>Mrs Clarke</p>"),
    DemoMessage(box: "F", from: "M. Garnier", subject: "Résultats du cross du collège", daysAgo: 7, hour: "15:21", read: true, body: "<p>Bravo à tous les participants du cross !</p><p>Le classement complet est affiché dans le hall. Les trois premiers de chaque catégorie sont qualifiés pour l’épreuve départementale.</p><p>M. Garnier</p>"),
    DemoMessage(box: "F", from: "Intendance", subject: "Menus de la cantine du mois", daysAgo: 9, hour: "09:00", read: true, body: "<p>Bonjour,</p><p>Les menus du mois sont disponibles. Un repas à thème « saveurs d’Italie » est prévu en fin de mois.</p><p>Le service de restauration</p>"),
    DemoMessage(box: "E1001", from: "Mme Roy", subject: "Groupes pour les exposés", daysAgo: 11, hour: "18:20", read: true, body: "<p>Bonjour,</p><p>Tu es dans le groupe 3 avec Inès et Hugo. Sujet : <em>la révolution industrielle en France</em>. Passage dans trois semaines.</p><p>Mme Roy</p>"),
    DemoMessage(box: "F", from: "Mrs Clarke", subject: "Échange linguistique : réunion d’information", daysAgo: 12, hour: "12:30", read: true, body: "<p>Dear parents,</p><p>Une réunion d’information sur l’échange avec notre collège partenaire en Angleterre aura lieu vendredi à 18 h en salle polyvalente.</p><p>Best regards,<br>Mrs Clarke</p>"),
    DemoMessage(box: "E1002", from: "Vie scolaire", subject: "Carnet de liaison oublié", daysAgo: 14, hour: "08:35", read: true, body: "<p>Bonjour Zoé,</p><p>Ton carnet de liaison a été retrouvé au CDI. Tu peux venir le chercher au bureau de la Vie scolaire.</p>"),
    DemoMessage(box: "F", from: "Infirmerie", subject: "Campagne de vaccination", daysAgo: 15, hour: "11:05", read: true, body: "<p>Madame, Monsieur,</p><p>Une campagne de vaccination facultative est organisée au collège. Le formulaire de consentement est à rapporter avant la fin du mois.</p><p>L’infirmière scolaire</p>"),
    DemoMessage(box: "F", from: "Principal", subject: "Bienvenue à tous", daysAgo: 30, hour: "08:00", read: true, body: "<p>Madame, Monsieur,</p><p>Toute l’équipe du collège vous souhaite une excellente année scolaire. Consultez régulièrement cet espace pour suivre la scolarité de votre enfant.</p><p>Le principal</p>"),
]

@MainActor
final class DemoService: SchoolService {
    let isDemo = true
    var onExpired: (() -> Void)?
    let account: Account?
    private var done: [Int: Bool] = [:]
    private var readIds = Set<Int>()

    init() {
        account = Account(
            id: 9000, typeCompte: "1", prenom: "Claire", nom: "Martin", etablissement: "Collège Les Oliviers (démo)",
            students: CHILDREN.map { Student(id: $0.id, prenom: $0.prenom, nom: $0.nom, classe: $0.classe) }
        )
    }

    private func wait(_ ms: Int = 250) async { try? await Task.sleep(for: .milliseconds(ms)) }
    private func child(_ id: Int) -> Child { CHILDREN.first { $0.id == id } ?? CHILDREN[0] }
    private var today: Date { ED.startOfDay(.now) }

    func login(identifiant: String, motdepasse: String, fa: DoubleAuthAnswer?) async throws -> LoginResult { await wait(400); return .ok }
    func getQCM() async throws -> QCM { QCM(question: "", propositions: []) }
    func answerQCM(_ raw: String) async throws -> DoubleAuthAnswer { DoubleAuthAnswer(cn: "", cv: "") }
    func clearCache() {}
    func forgetSession() {}

    // MARK: Notes

    private func periodes() -> [(id: String, label: String, start: Date, end: Date)] {
        let years = ED.schoolYear(today).split(separator: "-").compactMap { Int($0) }
        let y1 = years.first ?? 2026, y2 = years.last ?? 2027
        func d(_ y: Int, _ m: Int, _ day: Int) -> Date { ED.calendar.date(from: DateComponents(year: y, month: m, day: day)) ?? .now }
        return [
            ("A001", "1er trimestre", d(y1, 9, 1), d(y1, 12, 18)),
            ("A002", "2e trimestre", d(y2, 1, 5), d(y2, 3, 20)),
            ("A003", "3e trimestre", d(y2, 3, 23), d(y2, 7, 3)),
        ]
    }

    func notes(eleveId: Int) async throws -> NotesData {
        await wait()
        let c = child(eleveId)
        var r = RNG(c.id)
        let ps = periodes()
        var notes: [Note] = []
        var id = c.id * 1000
        for s in SUBJECTS {
            guard let level = c.level[s.code] else { continue }
            for p in ps {
                let count = 3 + Int(r.next() * 3) + (s.coef >= 3 ? 1 : 0)
                for i in 0 ..< count {
                    let span = p.end.timeIntervalSince(p.start)
                    var date = p.start.addingTimeInterval(span * ((Double(i) + 0.5 + (r.next() - 0.5) * 0.6) / Double(count)))
                    while ED.isWeekend(date) { date = ED.addDays(date, 1) }
                    let sur: Double = r.next() < 0.18 ? 10 : 20
                    let trend = (Double(i) / Double(count) - 0.5) * (r.next() * 2 - 0.6)
                    let raw = max(2, min(20, level + trend + (r.next() - 0.5) * 6.5))
                    let v = (raw * sur / 20 * 2).rounded() / 2
                    let abs = r.next() < 0.03
                    let evalName = r.pick(s.evals)
                    let coef = r.next() < 0.3 ? "2" : "1"
                    let nonSig = !abs && r.next() < 0.04
                    let classAvg = ((12.2 + (r.next() - 0.5) * 3) * (sur / 20) * 10).rounded() / 10
                    if ED.startOfDay(date) > today { continue }
                    notes.append(Note(
                        id: id, devoir: evalName, codePeriode: p.id, codeMatiere: s.code, matiere: s.libelle,
                        valeur: abs ? "Abs" : ED.avg(v, digits: v.truncatingRemainder(dividingBy: 1) == 0 ? 0 : 1),
                        noteSur: String(Int(sur)), coef: coef, date: date, dateSaisie: ED.addDays(date, 2),
                        nonSignificatif: nonSig, moyenneClasse: ED.avg(classAvg, digits: 1)
                    ))
                    id += 1
                }
            }
        }
        let periodList = ps.map { p -> Periode in
            let inP = notes.filter { $0.codePeriode == p.id }
            let disc = SUBJECTS.compactMap { s -> Discipline? in
                guard c.level[s.code] != nil, let m = NotesData.moyenne(inP.filter { $0.codeMatiere == s.code }) else { return nil }
                return Discipline(code: s.code, nom: s.libelle, moyenne: m, coef: s.coef)
            }
            var coefs = 0.0, total = 0.0
            for d in disc {
                coefs += d.coef
                total += (d.moyenne ?? 0) * d.coef
            }
            let gen: Double? = coefs > 0 ? total / coefs : nil
            return Periode(id: p.id, nom: p.label, annuel: false, debut: p.start, fin: p.end, moyenneGenerale: gen, disciplines: disc)
        }
        return NotesData(notes: notes, periodes: periodList)
    }

    // MARK: Emploi du temps

    func emploiDuTemps(eleveId: Int, debut: Date, fin: Date) async throws -> [Cours] {
        await wait()
        let c = child(eleveId)
        var out: [Cours] = []
        var id = 1
        var d = ED.startOfDay(debut)
        while d <= fin {
            let day = ED.iso(d)
            var r = RNG(hash(day) ^ c.id)
            for slot in c.week[ED.calendar.component(.weekday, from: d)] ?? [] {
                guard let sub = SUB[slot.code], let s = ED.dateTime("\(day) \(slot.start)"), let e = ED.dateTime("\(day) \(slot.end)") else { continue }
                let roll = r.next()
                out.append(Cours(id: id, matiere: sub.libelle, start: s, end: e, color: sub.color, prof: sub.prof,
                                 salle: roll > 0.9 && roll < 0.95 ? "CDI" : slot.salle, annule: roll >= 0.95, modifie: roll > 0.9 && roll < 0.95))
                id += 1
            }
            d = ED.addDays(d, 1)
        }
        return out
    }

    // MARK: Devoirs

    private struct HW { var resume: DevoirResume; let contenu: String; let prof: String }

    private func genDevoirs(_ c: Child) -> [HW] {
        var out: [HW] = []
        var id = c.id * 100
        for i in 0 ... 15 {
            let d = ED.addDays(today, i)
            guard let slots = c.week[ED.calendar.component(.weekday, from: d)] else { continue }
            let day = ED.iso(d)
            var r = RNG(hash(day) ^ (c.id * 7))
            var seen = Set<String>()
            let codes = slots.map { $0.code }.filter { seen.insert($0).inserted }.filter { _ in r.next() < 0.45 }.prefix(3)
            for code in codes {
                guard let sub = SUB[code] else { continue }
                let interro = r.next() < 0.18 && code != "EPS"
                var texte: String
                if interro {
                    texte = "Contrôle : \(r.pick(sub.evals).lowercased()). Réviser la leçon et les exercices faits en classe."
                } else {
                    texte = r.pick(sub.devoirs)
                    texte = texte.replacingOccurrences(of: "{n}", with: String(1 + Int(r.next() * 12)))
                    texte = texte.replacingOccurrences(of: "{m}", with: String(13 + Int(r.next() * 10)))
                    texte = texte.replacingOccurrences(of: "{q}", with: String(24 + Int(r.next() * 8)))
                    texte = texte.replacingOccurrences(of: "{p}", with: String(40 + Int(r.next() * 180)))
                }
                let donne = ED.iso(ED.addDays(d, -(2 + Int(r.next() * 6))))
                let eff = i <= 2 ? r.next() < 0.5 : r.next() < 0.15
                let res = DevoirResume(id: id, matiere: sub.libelle, codeMatiere: code, date: day, donneLe: donne,
                                       effectue: done[id] ?? eff, interrogation: interro)
                out.append(HW(resume: res, contenu: "<p>\(texte)</p>", prof: sub.prof))
                id += 1
            }
        }
        return out
    }

    func devoirs(eleveId: Int) async throws -> [DevoirResume] {
        await wait()
        return genDevoirs(child(eleveId)).map(\.resume)
    }

    func devoirsDuJour(eleveId: Int, date: String) async throws -> [DevoirDetail] {
        await wait(150)
        return genDevoirs(child(eleveId)).filter { $0.resume.date == date }.map {
            DevoirDetail(id: $0.resume.id, matiere: $0.resume.matiere, contenuHTML: $0.contenu, prof: $0.prof, interrogation: $0.resume.interrogation)
        }
    }

    func setDevoirFait(eleveId: Int, idDevoir: Int, fait: Bool) async throws {
        await wait(200)
        done[idDevoir] = fait
    }

    // MARK: Messagerie

    private func list() -> [(MessageResume, String)] {
        MESSAGES.enumerated().map { i, m in
            let id = 500 + i
            let date = ED.dateTime("\(ED.iso(ED.addDays(today, -m.daysAgo))) \(m.hour)") ?? .now
            return (MessageResume(messageId: id, box: m.box, subject: m.subject, date: date, read: m.read || readIds.contains(id), sender: m.from, hasFiles: false), m.body)
        }
    }

    func messages() async throws -> Inbox {
        await wait()
        return Inbox(items: list().map { $0.0 }, boxes: mailboxes(), unavailable: [])
    }

    func message(_ m: MessageResume) async throws -> MessageDetail {
        await wait(150)
        readIds.insert(m.messageId)
        let body = list().first { $0.0.messageId == m.messageId }?.1 ?? ""
        var r = m
        r.read = true
        return MessageDetail(resume: r, html: body, filesCount: 0)
    }
}
