import AppKit
import CoreServices
import UniformTypeIdentifiers

/// File access, limited to one folder. Every path from the page is relative and checked here.
final class Vault {
    let root: URL
    private let realRoot: String
    private var stream: FSEventStreamRef?
    private var onChange: (() -> Void)?
    private let fm = FileManager.default
    /// Where the earlier texts of this vault are kept.
    let versions: Versions

    init(root: URL, versions: Versions) throws {
        var isFolder: ObjCBool = false
        guard FileManager.default.fileExists(atPath: root.path, isDirectory: &isFolder), isFolder.boolValue else {
            throw Problem("The vault folder is missing: {0}", root.path)
        }
        self.root = root.standardizedFileURL
        realRoot = root.resolvingSymlinksInPath().path
        self.versions = versions
    }

    deinit { stopWatching() }

    func url(_ path: String) throws -> URL {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        guard !path.isEmpty, !parts.contains(where: { $0.isEmpty || $0.hasPrefix(".") }), !path.contains("\0") else {
            throw Problem("This name cannot be used: {0}", path)
        }
        let target = root.appendingPathComponent(path)
        // Resolve the closest existing parent so a symbolic link cannot lead outside the vault.
        var existing = target
        while !fm.fileExists(atPath: existing.path) && existing.path.count > root.path.count { existing.deleteLastPathComponent() }
        let real = existing.resolvingSymlinksInPath().path
        guard real == realRoot || real.hasPrefix(realRoot + "/") else { throw Problem("This file is outside the vault.") }
        return target
    }

    private static func kind(_ path: String) -> String? { [".md", ".canvas"].first { path.lowercased().hasSuffix($0) } }

    private func noteURL(_ path: String) throws -> URL {
        guard Self.kind(path) != nil else { throw Problem("Notes must end in .md and boards in .canvas") }
        return try url(path)
    }

    private func mtime(_ url: URL) -> Double {
        // Asked straight from the system: a vault may hold ten thousand files.
        var facts = stat()
        guard stat(url.path, &facts) == 0 else { return 0 }
        return (Double(facts.st_mtimespec.tv_sec) * 1000 + Double(facts.st_mtimespec.tv_nsec) / 1_000_000).rounded()
    }

    /// Lists the folders of the vault, the notes and boards whose date differs from `known`, and those that are `gone`.
    func scan(known: [String: Double]) throws -> [String: Any] {
        var notes: [[String: Any]] = [], boards: [[String: Any]] = [], folders: [String] = [], assets: [String] = [], unreadable: [String] = []
        var gone = known
        let keys: [URLResourceKey] = [.isDirectoryKey, .isRegularFileKey]
        guard let walker = fm.enumerator(at: root, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles, .skipsPackageDescendants]) else {
            throw Problem("The vault folder cannot be read. Check its permissions in Finder.")
        }
        let prefix = root.path.hasSuffix("/") ? root.path : root.path + "/"
        for case let item as URL in walker {
            var full = item.path
            // The same folder may have two names, such as /tmp and /private/tmp.
            if !full.hasPrefix(prefix) { full = item.standardizedFileURL.path }
            guard full.hasPrefix(prefix) else { continue }
            let path = String(full.dropFirst(prefix.count))
            let info = try? item.resourceValues(forKeys: Set(keys))
            if info?.isDirectory == true { folders.append(path); continue }
            guard info?.isRegularFile == true else { continue }
            guard let kind = Self.kind(path) else { assets.append(path); continue }
            let date = mtime(item)
            if known[path] == date { gone[path] = nil; continue }
            guard let text = try? String(contentsOf: item, encoding: .utf8) else { unreadable.append(path); continue }
            gone[path] = nil
            let entry: [String: Any] = ["path": path, "mtime": date, "content": text]
            if kind == ".md" { notes.append(entry) } else { boards.append(entry) }
        }
        return ["notes": notes, "boards": boards, "gone": Array(gone.keys), "folders": folders, "assets": assets, "unreadable": unreadable]
    }

    func create(_ path: String, _ content: String) throws -> [String: Any] {
        let target = try noteURL(path)
        guard !fm.fileExists(atPath: target.path) else { throw Problem("{0} already exists here.", target.lastPathComponent) }
        try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(content.utf8).write(to: target, options: .withoutOverwriting)
        return ["mtime": mtime(target)]
    }

    /// Writes only if the file is still the one the page last saw. Its present text is copied first.
    func write(_ path: String, _ content: String, expected: Double?) throws -> [String: Any] {
        let target = try noteURL(path)
        var answer: [String: Any] = [:]
        if fm.fileExists(atPath: target.path) {
            let now = mtime(target)
            if let expected, abs(now - expected) >= 1 {
                let disk = try String(contentsOf: target, encoding: .utf8)
                if disk != content { return ["conflict": true, "content": disk, "mtime": now] }
            }
            // Without a copy the new text is still written, because it exists nowhere else. The page tells.
            do {
                let present = try Data(contentsOf: target)
                if present != Data(content.utf8) { try versions.beforeWriting(path, present, written: Date(timeIntervalSince1970: now / 1000)) }
            } catch { answer["noCopy"] = error.localizedDescription }
        } else if expected != nil {
            return ["missing": true]
        } else {
            try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        }
        try Data(content.utf8).write(to: target, options: .atomic)
        answer["mtime"] = mtime(target)
        return answer
    }

    func rename(_ from: String, _ to: String) throws -> [String: Any] {
        let source = try url(from), target = try url(to)
        let caseOnly = source.path.lowercased() == target.path.lowercased()
        guard caseOnly || !fm.fileExists(atPath: target.path) else { throw Problem("{0} already exists there.", target.lastPathComponent) }
        try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try fm.moveItem(at: source, to: target)
        versions.move(from, to)
        return ["mtime": mtime(target)]
    }

    func trash(_ path: String) throws {
        try fm.trashItem(at: try url(path), resultingItemURL: nil)
    }

    func previous(_ path: String) throws -> [[String: Any]] { _ = try noteURL(path); return versions.list(path) }
    func previous(_ path: String, _ id: String) throws -> String { _ = try noteURL(path); return try versions.read(path, id) }
    func keep(_ path: String, _ content: String, reason: String) throws { _ = try noteURL(path); try versions.keep(path, Data(content.utf8), reason: reason) }

    func createFolder(_ path: String) throws {
        let target = try url(path)
        guard !fm.fileExists(atPath: target.path) else { throw Problem("A folder named {0} already exists here.", target.lastPathComponent) }
        try fm.createDirectory(at: target, withIntermediateDirectories: true)
    }

    // --- Files brought onto a board ---

    /// The path in the vault of a file that already lies in it, or nil.
    func inside(_ file: URL) -> String? {
        let real = file.resolvingSymlinksInPath().path
        guard real.hasPrefix(realRoot + "/") else { return nil }
        let path = String(real.dropFirst(realRoot.count + 1))
        return (try? url(path)) != nil ? path : nil
    }

    /// Copies files from elsewhere into a folder of the vault and gives their paths there. A file already in the vault
    /// stays where it is, and one with the same name and the same content is not copied twice. Folders are skipped.
    func bring(_ files: [URL], into folder: String) throws -> [String: [String]] {
        let (place, prefix) = try destination(folder)
        var paths: [String] = [], skipped: [String] = []
        for file in files {
            var isFolder: ObjCBool = false
            guard fm.fileExists(atPath: file.path, isDirectory: &isFolder), !isFolder.boolValue else { skipped.append(file.lastPathComponent); continue }
            if let own = inside(file) { paths.append(own); continue }
            let target = try free(file.lastPathComponent, in: place, same: file)
            if !fm.fileExists(atPath: target.path) {
                do { try fm.copyItem(at: file, to: target) } catch { throw Problem("{0} could not be copied into the vault.", file.lastPathComponent) }
            }
            paths.append(prefix + target.lastPathComponent)
        }
        return ["files": paths, "skipped": skipped]
    }

    /// Writes a picture from the clipboard into a folder of the vault.
    func savePicture(_ png: Data, named name: String, into folder: String) throws -> [String: [String]] {
        let (place, prefix) = try destination(folder), target = try free(name, in: place, same: nil)
        try png.write(to: target, options: .withoutOverwriting)
        return ["files": [prefix + target.lastPathComponent], "skipped": []]
    }

    /// The folder of the board, or the top of the vault when that folder has gone.
    private func destination(_ folder: String) throws -> (URL, String) {
        guard !folder.isEmpty else { return (root, "") }
        let place = try url(folder)
        var isFolder: ObjCBool = false
        guard fm.fileExists(atPath: place.path, isDirectory: &isFolder), isFolder.boolValue else { return (root, "") }
        return (place, folder + "/")
    }

    /// A name not taken yet in the folder: Plan.pdf, then Plan 2.pdf. The same file under the same name is used again.
    private func free(_ name: String, in place: URL, same: URL?) throws -> URL {
        let clean = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        var base = (clean as NSString).deletingPathExtension
        let ext = (clean as NSString).pathExtension
        // A name that starts with a dot would be hidden, and the app does not read hidden files.
        if base.isEmpty || base.hasPrefix(".") { base = "File " + base.drop { $0 == "." } }
        for n in 1...999 {
            let candidate = place.appendingPathComponent((n == 1 ? base : "\(base) \(n)") + (ext.isEmpty ? "" : "." + ext))
            if !fm.fileExists(atPath: candidate.path) { return candidate }
            if let same, fm.contentsEqual(atPath: same.path, andPath: candidate.path) { return candidate }
        }
        throw Problem("{0} already exists here.", clean)
    }

    /// Whether a card may open a file in its own app: documents, pictures, sound and video. Never a program, a script
    /// or a page that would run code, since a board can come from someone else.
    static func openable(_ file: URL) -> Bool {
        guard let type = UTType(filenameExtension: file.pathExtension) else { return false }
        let never: [UTType] = [.executable, .script, .sourceCode, .application, .bundle, .html, .svg, .xml, .webArchive, .aliasFile, .symbolicLink]
        let fine: [UTType] = [.pdf, .image, .audiovisualContent, .presentation, .spreadsheet, .plainText, .rtf, .rtfd, .epub, .compositeContent]
        return !never.contains(where: type.conforms) && fine.contains(where: type.conforms)
    }

    func watch(_ change: @escaping () -> Void) {
        onChange = change
        var context = FSEventStreamContext(version: 0, info: Unmanaged.passUnretained(self).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        let callback: FSEventStreamCallback = { _, info, _, _, _, _ in
            guard let info else { return }
            Unmanaged<Vault>.fromOpaque(info).takeUnretainedValue().onChange?()
        }
        guard let created = FSEventStreamCreate(nil, callback, &context, [root.path] as CFArray,
                                                FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 0.6,
                                                FSEventStreamCreateFlags(kFSEventStreamCreateFlagFileEvents)) else { return }
        FSEventStreamSetDispatchQueue(created, .main)
        FSEventStreamStart(created)
        stream = created
    }

    func stopWatching() {
        onChange = nil
        guard let stream else { return }
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        self.stream = nil
    }
}
