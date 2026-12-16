import AppKit
import WebKit

/// The only door between the page and the Mac. Unknown actions are refused.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    let config = ConfigStore()
    private(set) var vault: Vault?
    private let calendars = Calendars()
    private lazy var feeds = Feeds(folder: config.folder)
    private let disk = DispatchQueue(label: "ephemeris.disk")
    weak var webView: WKWebView?
    private var vaultProblem: String?
    /// Called after the language has changed, to write the menus again.
    var onLanguage: (() -> Void)?

    override init() {
        super.init()
        Words.choose(config.value.prefs["language"] ?? "auto")
        var path = config.value.vaultPath
        #if DEV_TOOLS
        if let forced = ProcessInfo.processInfo.environment["EPHEMERIS_VAULT"] { path = forced }
        #endif
        if let path {
            do { try open(URL(fileURLWithPath: path, isDirectory: true), remember: false) } catch { vaultProblem = error.localizedDescription }
        }
        calendars.watch { [weak self] in self?.send("calendars") }
    }

    func send(_ event: String, _ detail: String = "") {
        webView?.callAsyncJavaScript("window.ephemeris?.receive(event, detail)", arguments: ["event": event, "detail": detail], in: nil, in: .page)
    }

    private func open(_ folder: URL, remember: Bool) throws {
        let root = folder.standardizedFileURL
        // Checked first, so that a folder that is not there leaves no trace in the settings.
        let there = FileManager.default.fileExists(atPath: root.path), settings = there ? config.settings(of: root) : VaultSettings()
        let next = try Vault(root: root, versions: Versions(folder: Versions.place(in: config.folder, vault: root.lastPathComponent, id: settings.id)))
        vault?.stopWatching()
        vault = next
        vaultProblem = nil
        disk.async { next.versions.sweep() }
        next.watch { [weak self] in self?.send("vault") }
        if remember { try config.update { $0.vaultPath = root.path } }
    }

    private func shown(_ path: String) -> String { (path as NSString).abbreviatingWithTildeInPath }

    private var vaultInfo: Any {
        guard let root = vault?.root else { return NSNull() }
        // The other vaults opened before, so that one can go from one to the other without the file panel.
        let others = config.value.vaults.filter { $0.key != root.path && FileManager.default.fileExists(atPath: $0.key) }
            .map { ["id": $0.value.id, "name": ($0.key as NSString).lastPathComponent, "path": shown($0.key)] }
            .sorted { ($0["name"] ?? "").localizedStandardCompare($1["name"] ?? "") == .orderedAscending }
        return ["name": root.lastPathComponent, "path": shown(root.path), "prefs": config.value.vaults[root.path]?.prefs ?? [:], "others": others] as [String: Any]
    }

    private func feedInfo(_ f: Feed) -> [String: Any] {
        // The full address is a secret: the page only needs to show where it points.
        ["id": f.id, "name": f.name, "color": f.color, "host": URL(string: f.url)?.host ?? ""]
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == AppScheme.name,
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "Refused"); return
        }
        let args = body["args"] as? [String: Any] ?? [:]
        let answer: (Result<Any, Error>) -> Void = { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let value): replyHandler(value, nil)
                case .failure(let error): replyHandler(nil, error.localizedDescription)
                }
            }
        }
        do { try handle(action, args, answer) } catch { answer(.failure(error)) }
    }

    private func handle(_ action: String, _ args: [String: Any], _ answer: @escaping (Result<Any, Error>) -> Void) throws {
        func text(_ key: String) throws -> String {
            guard let value = args[key] as? String else { throw Problem("Missing value: {0}", key) }
            return value
        }
        func onDisk(_ work: @escaping (Vault) throws -> Any) throws {
            guard let vault else { throw Problem("No vault is open.") }
            disk.async { answer(Result { try work(vault) }) }
        }

        switch action {
        case "boot":
            let format = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? "HH"
            answer(.success([
                "vault": vaultInfo, "vaultProblem": vaultProblem as Any? ?? NSNull(),
                "firstDay": Calendar.current.firstWeekday - 1, "hour12": format.contains("a"),
                "region": Locale.current.region?.identifier ?? "", "language": Words.language, "keys": Keys.signs, "access": calendars.access, "feeds": config.value.feeds.map(feedInfo), "prefs": config.value.prefs,
            ]))

        case "vault.open":
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.canCreateDirectories = true
            panel.message = say("Choose a folder of Markdown notes. An Obsidian vault works as it is.")
            panel.prompt = say("Open vault")
            guard panel.runModal() == .OK, let url = panel.url else { answer(.success(["cancelled": true])); return }
            try open(url, remember: true)
            answer(.success(["vault": vaultInfo]))

        case "vault.switch":
            // Only a vault that was chosen in the file panel before.
            let id = try text("id")
            guard let path = config.value.vaults.first(where: { $0.value.id == id })?.key else { throw Problem("This vault is no longer there.") }
            try open(URL(fileURLWithPath: path, isDirectory: true), remember: true)
            answer(.success(["vault": vaultInfo]))

        case "vault.create":
            let panel = NSSavePanel()
            panel.nameFieldStringValue = say("My vault")
            panel.nameFieldLabel = say("Vault name:")
            panel.message = say("Ephemeris creates this folder and keeps your notes in it.")
            panel.prompt = say("Create vault")
            guard panel.runModal() == .OK, let url = panel.url else { answer(.success(["cancelled": true])); return }
            guard !FileManager.default.fileExists(atPath: url.path) else { throw Problem("{0} already exists. Open it as a vault, or choose another name.", url.lastPathComponent) }
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            try open(url, remember: true)
            answer(.success(["vault": vaultInfo, "created": true]))

        case "vault.scan":
            // One text rather than ten thousand values: those would hold the window while they cross over.
            let known = try text("known")
            try onDisk { try $0.scan(known: JSONDecoder().decode([String: Double].self, from: Data(known.utf8))) }
        case "vault.reveal":
            guard let vault else { throw Problem("No vault is open.") }
            let path = args["path"] as? String ?? ""
            NSWorkspace.shared.activateFileViewerSelecting([path.isEmpty ? vault.root : try vault.url(path)])
            answer(.success(true))

        case "note.create":
            let path = try text("path"), content = try text("content")
            try onDisk { try $0.create(path, content) }
        case "note.write":
            let path = try text("path"), content = try text("content"), expected = args["expected"] as? Double
            try onDisk { try $0.write(path, content, expected: expected) }
        case "file.rename":
            let from = try text("from"), to = try text("to")
            try onDisk { try $0.rename(from, to) }
        case "file.trash":
            let path = try text("path")
            try onDisk { try $0.trash(path); return true }
        case "folder.create":
            let path = try text("path")
            try onDisk { try $0.createFolder(path); return true }

        case "versions.list":
            let path = try text("path")
            try onDisk { try $0.previous(path) }
        case "versions.read":
            let path = try text("path"), id = try text("id")
            try onDisk { try $0.previous(path, id) }
        case "versions.keep":
            let path = try text("path"), content = try text("content"), reason = try text("reason")
            try onDisk { try $0.keep(path, content, reason: reason); return true }
        case "versions.reveal":
            guard let folder = vault?.versions.folder else { throw Problem("No vault is open.") }
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            NSWorkspace.shared.activateFileViewerSelecting([folder])
            answer(.success(true))

        case "calendar.request":
            calendars.request { answer(.success($0)) }
        case "calendar.access":
            answer(.success(calendars.access))
        case "calendar.list":
            answer(.success(calendars.list()))
        case "calendar.events":
            guard let start = args["start"] as? Double, let end = args["end"] as? Double, end > start, end - start < 400 * 86_400_000 else { throw Problem("Invalid date range.") }
            let calendars = self.calendars
            DispatchQueue.global(qos: .userInitiated).async {
                answer(.success(calendars.events(from: Date(timeIntervalSince1970: start / 1000), to: Date(timeIntervalSince1970: end / 1000))))
            }
        case "calendar.create":
            try calendars.create(args)
            answer(.success(true))

        case "feed.add":
            let url = try Feeds.address(try text("url")), name = args["name"] as? String ?? "", color = try text("color")
            guard !config.value.feeds.contains(where: { $0.url == url.absoluteString }) else { throw Problem("This calendar is already connected.") }
            Task { @MainActor in
                do {
                    let body = try await self.feeds.download(url)
                    let feed = Feed(id: UUID().uuidString, name: name, url: url.absoluteString, color: color)
                    try self.config.update { $0.feeds.append(feed) }
                    self.feeds.keep(body, for: feed.id)
                    answer(.success(["feed": self.feedInfo(feed), "text": body]))
                } catch { answer(.failure(error)) }
            }
        case "feed.name":
            let id = try text("id"), name = try text("name")
            try config.update { c in if let i = c.feeds.firstIndex(where: { $0.id == id }) { c.feeds[i].name = name } }
            answer(.success(true))
        case "feed.refresh":
            let id = try text("id")
            guard let feed = config.value.feeds.first(where: { $0.id == id }) else { throw Problem("This calendar is no longer connected.") }
            Task { @MainActor in answer(.success(await self.feeds.refresh(feed))) }
        case "feed.remove":
            let id = try text("id")
            try config.update { $0.feeds.removeAll { $0.id == id } }
            feeds.forget(id)
            answer(.success(true))

        case "prefs.set":
            let key = try text("key"), value = try text("value")
            try config.update { $0.prefs[key] = value }
            answer(.success(true))

        case "vault.prefs.set":
            let key = try text("key"), value = try text("value")
            guard let path = vault?.root.path else { throw Problem("No vault is open.") }
            try config.update { $0.vaults[path, default: VaultSettings()].prefs[key] = value }
            answer(.success(true))

        case "language.set":
            let choice = try text("language")
            guard ["auto", "en", "fr"].contains(choice) else { throw Problem("Unknown language.") }
            try config.update { $0.prefs["language"] = choice }
            Words.choose(choice)
            onLanguage?()
            answer(.success(true))

        case "edit.paste":
            // The same command as Edit > Paste: the page only receives what lands in its focused field.
            answer(.success(NSApp.sendAction(#selector(NSText.paste(_:)), to: webView, from: nil)))

        #if DEV_TOOLS
        case "dev.menus":
            // Every menu as it is shown, with its keys.
            var lines: [String] = []
            for top in NSApp.mainMenu?.items ?? [] { for item in top.submenu?.items ?? [] where !item.isSeparatorItem { lines.append("\(top.submenu?.title ?? "") > \(item.title) [\(item.keyEquivalent)]") } }
            answer(.success(lines))

        case "dev.unlock":
            try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: (vault?.root.path ?? "/nowhere") + "/" + (try text("path")))
            answer(.success(true))

        case "dev.command-v":
            // The keys themselves, through the menu, as when a person presses them.
            let press = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: webView?.window?.windowNumber ?? 0, context: nil, characters: "v", charactersIgnoringModifiers: "v", isARepeat: false, keyCode: 9)
            NSApp.activate(ignoringOtherApps: true)
            webView?.window?.makeKeyAndOrderFront(nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                if let press { NSApp.sendEvent(press) }
                answer(.success(NSApp.isActive))
            }

        case "dev.click":
            // The mouse itself, through the window and its title bar, as when a person clicks. x and y are those of the page.
            guard let web = webView, let window = web.window, let x = args["x"] as? Double, let y = args["y"] as? Double else { throw Problem("Missing value: {0}", "x, y") }
            let spot = web.convert(NSPoint(x: x, y: web.isFlipped ? y : web.bounds.height - y), to: nil)
            NSApp.activate(ignoringOtherApps: true)
            window.makeKeyAndOrderFront(nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                    if let press = NSEvent.mouseEvent(with: kind, location: spot, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseDown ? 1 : 0) { NSApp.sendEvent(press) }
                }
                answer(.success(NSApp.isActive))
            }
        #endif

        case "open.url":
            guard let url = URL(string: try text("url")), ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { throw Problem("This link cannot be opened.") }
            NSWorkspace.shared.open(url)
            answer(.success(true))
        case "open.settings":
            let panes = ["accounts": "x-apple.systempreferences:com.apple.Internet-Accounts-Settings.extension",
                         "privacy": "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars"]
            guard let pane = panes[try text("pane")], let url = URL(string: pane) else { throw Problem("Unknown settings pane.") }
            NSWorkspace.shared.open(url)
            answer(.success(true))

        default:
            throw Problem("Unknown action: {0}", action)
        }
    }
}
