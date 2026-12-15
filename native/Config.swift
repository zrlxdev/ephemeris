import Foundation

struct Feed: Codable {
    var id: String
    var name: String
    var url: String
    var color: String
}

struct Config: Codable {
    var vaultPath: String?
    var feeds: [Feed] = []
    var prefs: [String: String] = [:]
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
