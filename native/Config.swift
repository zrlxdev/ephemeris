import Foundation

struct Feed: Codable {
    var id: String
    var name: String
    var url: String
    var color: String
}

/// What is remembered for one vault.
struct VaultSettings: Codable {
    /// Names the folder of its earlier versions.
    var id = UUID().uuidString
    /// Disk and file number: finds the vault again after it was renamed or moved.
    var mark: String?
    var prefs: [String: String] = [:]
}

struct Config: Codable {
    var vaultPath: String?
    var feeds: [Feed] = []
    var prefs: [String: String] = [:]
    /// By path.
    var vaults: [String: VaultSettings] = [:]

    init() {}

    // Each part may be missing: the file may come from an earlier version.
    init(from decoder: Decoder) throws {
        let saved = try decoder.container(keyedBy: CodingKeys.self)
        vaultPath = try saved.decodeIfPresent(String.self, forKey: .vaultPath)
        feeds = try saved.decodeIfPresent([Feed].self, forKey: .feeds) ?? []
        prefs = try saved.decodeIfPresent([String: String].self, forKey: .prefs) ?? [:]
        vaults = try saved.decodeIfPresent([String: VaultSettings].self, forKey: .vaults) ?? [:]
    }
}

/// Settings live outside the vault: calendar links are private addresses and a vault may be synced or shared.
final class ConfigStore {
    let folder: URL
    private let file: URL
    private(set) var value = Config()

    init() {
        var base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Ephemeris", isDirectory: true)
        #if DEV_TOOLS
        if let dir = ProcessInfo.processInfo.environment["EPHEMERIS_CONFIG_DIR"] { base = URL(fileURLWithPath: dir, isDirectory: true) }
        #endif
        folder = base
        file = base.appendingPathComponent("config.json")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        if let data = try? Data(contentsOf: file) {
            if let saved = try? JSONDecoder().decode(Config.self, from: data) {
                value = saved
            } else {
                // Keep an unreadable file for inspection instead of overwriting it.
                try? FileManager.default.moveItem(at: file, to: base.appendingPathComponent("config-unreadable-\(Int(Date().timeIntervalSince1970)).json"))
            }
        }
    }

    /// The settings of a vault, created the first time it is opened.
    func settings(of folder: URL) -> VaultSettings {
        let path = folder.path, facts = try? FileManager.default.attributesOfItem(atPath: path)
        let mark = facts.flatMap { f in (f[.systemNumber] as? Int).flatMap { disk in (f[.systemFileNumber] as? Int).map { "\(disk)-\($0)" } } }
        if let known = value.vaults[path], known.mark == mark { return known }
        // A failed write is not lost: the settings are in memory and the next change writes them.
        try? update { c in
            var one = c.vaults[path] ?? VaultSettings()
            if c.vaults[path] == nil, let moved = c.vaults.first(where: { mark != nil && $0.value.mark == mark && !FileManager.default.fileExists(atPath: $0.key) }) {
                one = moved.value
                c.vaults[moved.key] = nil
            } else if c.vaults[path] == nil, let last = c.vaultPath, URL(fileURLWithPath: last, isDirectory: true).standardizedFileURL.path == path {
                // Until version 1.1, these two were shared by every vault.
                for key in ["lastNote", "boardCams"] { one.prefs[key] = c.prefs[key] }
            }
            one.mark = mark
            c.vaults[path] = one
        }
        return value.vaults[path] ?? VaultSettings()
    }

    func update(_ change: (inout Config) -> Void) throws {
        change(&value)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        try encoder.encode(value).write(to: file, options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }
}

/// An error whose text is shown to the user as is.
struct Problem: LocalizedError {
    let message: String
    init(_ message: String, _ values: String...) { self.message = fill(message, values) }
    var errorDescription: String? { message }
}
