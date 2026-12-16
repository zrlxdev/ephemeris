import Foundation

/// Earlier texts of notes and boards. They stay on this Mac, outside the vault, in folders that mirror it,
/// so they can be read from Finder too: Versions/<vault>/<path of the note>/<moment>-<reason>.md
final class Versions {
    /// While a note is being written, one copy at most in this time.
    private static let pause: TimeInterval = 300
    /// After a day, one copy a day is enough. After this long, none is kept.
    private static let day: TimeInterval = 86_400, life: TimeInterval = 90 * 86_400
    private static let reasons = ["edit", "conflict", "restore"]

    let folder: URL
    private let fm = FileManager.default
    private var last: [String: Date] = [:]

    private struct Copy { let url: URL, id: String, moment: Date, reason: String }

    init(folder: URL) { self.folder = folder }

    /// The folder of a vault carries its name, to be found from Finder, and the start of its id. It follows the vault to a new name.
    static func place(in settings: URL, vault: String, id: String) -> URL {
        let fm = FileManager.default, all = settings.appendingPathComponent("Versions", isDirectory: true), end = " \(id.prefix(8))"
        let wanted = all.appendingPathComponent(vault + end, isDirectory: true)
        guard !fm.fileExists(atPath: wanted.path), let old = (try? fm.contentsOfDirectory(atPath: all.path))?.first(where: { $0.hasSuffix(end) }) else { return wanted }
        let before = all.appendingPathComponent(old, isDirectory: true)
        do { try fm.moveItem(at: before, to: wanted); return wanted } catch { return before }
    }

    /// Called before a file is written over. `written` is when its present text reached the disk.
    func beforeWriting(_ path: String, _ data: Data, written: Date) throws {
        if let recent = last[path], Date().timeIntervalSince(recent) < Self.pause { return }
        try keep(path, data, reason: "edit", written: written)
        last[path] = Date()
    }

    func keep(_ path: String, _ data: Data, reason: String, written: Date = Date()) throws {
        guard Self.reasons.contains(reason) else { throw Problem("Missing value: {0}", "reason") }
        let place = folder.appendingPathComponent(path, isDirectory: true), old = copies(in: place)
        if let newest = old.last, (try? Data(contentsOf: newest.url)) == data { return }
        if !fm.fileExists(atPath: folder.path) { try fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700]) }
        try fm.createDirectory(at: place, withIntermediateDirectories: true)
        var moment = Int(Date().timeIntervalSince1970 * 1000)
        if let newest = old.last { moment = max(moment, Int(newest.moment.timeIntervalSince1970 * 1000) + 1) }
        let copy = place.appendingPathComponent("\(moment)-\(reason).\((path as NSString).pathExtension)")
        try data.write(to: copy, options: .atomic)
        try? fm.setAttributes([.modificationDate: written], ofItemAtPath: copy.path)
        thin(old)
    }

    /// Latest first.
    func list(_ path: String) -> [[String: Any]] {
        copies(in: folder.appendingPathComponent(path, isDirectory: true)).reversed().map { copy in
            let facts = try? fm.attributesOfItem(atPath: copy.url.path)
            let written = (facts?[.modificationDate] as? Date) ?? copy.moment
            return ["id": copy.id, "reason": copy.reason, "time": (written.timeIntervalSince1970 * 1000).rounded()]
        }
    }

    func read(_ path: String, _ id: String) throws -> String {
        guard let copy = copies(in: folder.appendingPathComponent(path, isDirectory: true)).first(where: { $0.id == id }) else { throw Problem("This version is no longer there.") }
        return try String(contentsOf: copy.url, encoding: .utf8)
    }

    /// The copies of a file follow it to its new name.
    func move(_ from: String, _ to: String) {
        let source = folder.appendingPathComponent(from), target = folder.appendingPathComponent(to)
        last[to] = last.removeValue(forKey: from)
        guard fm.fileExists(atPath: source.path) else { return }
        try? fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        if from.lowercased() == to.lowercased() || !fm.fileExists(atPath: target.path) { try? fm.moveItem(at: source, to: target); return }
        for copy in copies(in: source) { try? fm.moveItem(at: copy.url, to: target.appendingPathComponent(copy.url.lastPathComponent)) }
    }

    /// Forgets what has become too old, once each time a vault is opened.
    func sweep() {
        guard let walker = fm.enumerator(at: folder, includingPropertiesForKeys: [.isDirectoryKey]) else { return }
        var places: [URL] = []
        for case let item as URL in walker where (try? item.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true { places.append(item) }
        // The deepest first, so that a folder left empty goes after what it held.
        for place in places.sorted(by: { $0.path.count > $1.path.count }) {
            thin(copies(in: place))
            if (try? fm.contentsOfDirectory(atPath: place.path))?.isEmpty == true { try? fm.removeItem(at: place) }
        }
    }

    /// Oldest first. Only files named by this class: a folder here may also belong to a note in a folder of the same name.
    private func copies(in place: URL) -> [Copy] {
        let files = (try? fm.contentsOfDirectory(at: place, includingPropertiesForKeys: nil)) ?? []
        return files.compactMap { url -> Copy? in
            let id = url.deletingPathExtension().lastPathComponent, parts = id.split(separator: "-")
            guard parts.count == 2, let moment = Double(parts[0]), Self.reasons.contains(String(parts[1])) else { return nil }
            return Copy(url: url, id: id, moment: Date(timeIntervalSince1970: moment / 1000), reason: String(parts[1]))
        }.sorted { $0.moment < $1.moment }
    }

    private func thin(_ all: [Copy]) {
        let now = Date()
        for (i, copy) in all.enumerated() {
            let age = now.timeIntervalSince(copy.moment), next = i + 1 < all.count ? all[i + 1] : nil
            let replaced = age > Self.day && copy.reason == "edit" && next.map { Calendar.current.isDate($0.moment, inSameDayAs: copy.moment) } == true
            if age > Self.life || replaced { try? fm.removeItem(at: copy.url) }
        }
    }
}
