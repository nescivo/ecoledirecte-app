import Foundation

/// Lecture tolérante du JSON d'EcoleDirecte (nombres parfois en texte, champs parfois absents).
struct J {
    let raw: Any?

    init(_ raw: Any?) { self.raw = raw }

    subscript(key: String) -> J { J((raw as? [String: Any])?[key]) }

    var string: String? {
        switch raw {
        case let s as String: return s
        case let n as NSNumber: return n.stringValue
        default: return nil
        }
    }

    var str: String { string ?? "" }

    var int: Int? {
        if let n = raw as? NSNumber { return n.intValue }
        if let s = raw as? String { return Int(s) }
        return nil
    }

    var double: Double? {
        if let n = raw as? NSNumber { return n.doubleValue }
        if let s = raw as? String { return ED.number(s) }
        return nil
    }

    var bool: Bool {
        if let b = raw as? Bool { return b }
        if let n = raw as? NSNumber { return n.boolValue }
        if let s = raw as? String { return s == "true" || s == "1" }
        return false
    }

    var array: [J] { (raw as? [Any])?.map { J($0) } ?? [] }

    var dict: [String: J] { ((raw as? [String: Any]) ?? [:]).mapValues { J($0) } }

    var isNull: Bool { raw == nil || raw is NSNull }
}

/// Utilitaires communs : dates (heure de Paris), année scolaire, base64, nombres « 15,5 ».
enum ED {
    static let timeZone = TimeZone(identifier: "Europe/Paris") ?? .current
    static let locale = Locale(identifier: "fr_FR")

    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = locale
        c.timeZone = timeZone
        c.firstWeekday = 2 // lundi
        c.minimumDaysInFirstWeek = 4 // semaines ISO, comme Outlook en France
        return c
    }()

    private static func posix(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = timeZone
        f.dateFormat = format
        return f
    }

    private static let dayFormatter = posix("yyyy-MM-dd")
    private static let minuteFormatter = posix("yyyy-MM-dd HH:mm")

    static func day(_ s: String?) -> Date? {
        guard let s, s.count >= 10 else { return nil }
        return dayFormatter.date(from: String(s.prefix(10)))
    }

    static func dateTime(_ s: String?) -> Date? {
        guard let s else { return nil }
        if s.count >= 16, let d = minuteFormatter.date(from: String(s.prefix(16))) { return d }
        return day(s)
    }

    static func iso(_ d: Date) -> String { dayFormatter.string(from: d) }

    static func startOfDay(_ d: Date) -> Date { calendar.startOfDay(for: d) }

    static func addDays(_ d: Date, _ n: Int) -> Date { calendar.date(byAdding: .day, value: n, to: d) ?? d }

    static func monday(of d: Date) -> Date {
        let day = startOfDay(d)
        let weekday = calendar.component(.weekday, from: day) // 1 = dimanche
        return addDays(day, -((weekday + 5) % 7))
    }

    static func weekNumber(_ d: Date) -> Int { calendar.component(.weekOfYear, from: d) }

    static func isWeekend(_ d: Date) -> Bool {
        let w = calendar.component(.weekday, from: d)
        return w == 1 || w == 7
    }

    /// "2026-2027" (bascule au 1er août).
    static func schoolYear(_ d: Date = .now) -> String {
        let y = calendar.component(.year, from: d)
        return calendar.component(.month, from: d) >= 8 ? "\(y)-\(y + 1)" : "\(y - 1)-\(y)"
    }

    static func b64decode(_ s: String?) -> String {
        guard let s, let data = Data(base64Encoded: s, options: .ignoreUnknownCharacters) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    static func b64encode(_ s: String) -> String { Data(s.utf8).base64EncodedString() }

    static func number(_ s: String?) -> Double? {
        guard let s else { return nil }
        return Double(s.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces))
    }

    /// Format français d'une date à partir d'un gabarit ("EEEEdMMMM", "HHmm"…).
    static func format(_ d: Date, _ template: String) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = timeZone
        f.setLocalizedDateFormatFromTemplate(template)
        return f.string(from: d)
    }

    static func time(_ d: Date) -> String { format(d, "HHmm") }

    /// 13.75 -> "13,75"
    static func avg(_ v: Double?, digits: Int = 2) -> String {
        guard let v, v.isFinite else { return "–" }
        return String(format: "%.\(digits)f", v).replacingOccurrences(of: ".", with: ",")
    }

    /// "Aujourd'hui", "Demain", "Lundi 14 décembre"
    static func relativeDay(_ d: Date) -> String {
        let today = startOfDay(.now)
        let diff = calendar.dateComponents([.day], from: today, to: startOfDay(d)).day ?? 0
        switch diff {
        case 0: return "Aujourd'hui"
        case 1: return "Demain"
        case -1: return "Hier"
        default: return format(d, "EEEEdMMMM").capitalizedFirst
        }
    }
}

extension String {
    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }

    /// Minuscules sans accents : « reunion » trouve « Réunion ».
    var folded: String { folding(options: [.caseInsensitive, .diacriticInsensitive], locale: ED.locale) }
}

extension CharacterSet {
    /// Caractères laissés tels quels par encodeURIComponent (JavaScript).
    static let uriComponent = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")
}
