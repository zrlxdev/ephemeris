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
    /// Set by the page: the folder of the open board, where dropped and pasted files go, and whether ⌘V is for the board.
    private(set) var boardFolder: String?
    private(set) var boardPaste = false
    static let cardsType = NSPasteboard.PasteboardType("local.ephemeris.cards")
    #if DEV_TOOLS
    // The tests use a clipboard of their own, so that they never touch the one of the person.
    static var clipboard = NSPasteboard.general
    #else
    static let clipboard = NSPasteboard.general
    #endif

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
        feeds.watch { [weak self] in self?.send("online") }
    }

    func send(_ event: String, _ detail: String = "") {
        webView?.callAsyncJavaScript("window.ephemeris?.receive(event, detail)", arguments: ["event": event, "detail": detail], in: nil, in: .page)
    }

    private func send(_ event: String, json: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: json), let text = String(data: data, encoding: .utf8) else { return }
        send(event, text)
    }

    /// Copies files into the vault away from the window, then tells the page what to show.
    private func bring(_ event: String, _ extra: [String: Any], _ work: @escaping (Vault) throws -> [String: [String]]) {
        guard let vault else { return }
        disk.async {
            let result = Result { try work(vault) }
            DispatchQueue.main.async {
                switch result {
                case .success(let found): self.send(event, json: extra.merging(found) { a, _ in a })
                case .failure(let error): self.send(event, json: extra.merging(["problem": error.localizedDescription]) { a, _ in a })
                }
            }
        }
    }

    /// ⌘V on a board. Cards copied from a board come first, then files, then a picture, then text.
    func pasteOnBoard() {
        guard let folder = boardFolder else { return }
        let clip = Self.clipboard
        if let cards = clip.string(forType: Self.cardsType) { send("paste", json: ["cards": cards]); return }
        if let files = clip.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !files.isEmpty {
            bring("paste", [:]) { try $0.bring(files, into: folder) }
            return
        }
        // A picture, unless the clipboard holds text first, as when a web page with pictures is copied.
        let pictures: [NSPasteboard.PasteboardType] = [.png, .tiff, .init("public.jpeg"), .init("public.heic")]
        let text = clip.string(forType: .string), first = clip.types?.first
        if text == nil || pictures.contains(where: { $0 == first }), let png = picture(clip) {
            let stamp = DateFormatter()
            stamp.locale = Locale(identifier: "en_US_POSIX")
            stamp.dateFormat = "yyyy-MM-dd HH.mm.ss"
            let name = say("Pasted picture {0}", stamp.string(from: Date())) + ".png"
            bring("paste", [:]) { try $0.savePicture(png, named: name, into: folder) }
            return
        }
        if let text { send("paste", json: ["text": text]) }
    }

    private func picture(_ clip: NSPasteboard) -> Data? {
        if let png = clip.data(forType: .png) { return png }
        guard let image = NSImage(pasteboard: clip), let tiff = image.tiffRepresentation else { return nil }
        return NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
    }

    /// Files dropped from the Finder on the window while a board is open.
    func dropOnBoard(_ files: [URL], x: Double, y: Double) {
        guard let folder = boardFolder else { return }
        bring("drop", ["x": x, "y": y]) { try $0.bring(files, into: folder) }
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
        case "dev.clipboard":
            // A clipboard of the tests, filled with a picture, files or text.
            let clip = NSPasteboard(name: .init("local.ephemeris.test"))
            Self.clipboard = clip
            clip.clearContents()
            if let files = args["files"] as? [String] { clip.writeObjects(files.map { URL(fileURLWithPath: $0) as NSURL }) }
            if args["picture"] as? Bool == true, let image = NSImage(size: NSSize(width: 4, height: 3), flipped: false, drawingHandler: { NSColor.systemTeal.setFill(); $0.fill(); return true }).tiffRepresentation { clip.setData(image, forType: .tiff) }
            if let text = args["text"] as? String { clip.setString(text, forType: .string) }
            answer(.success(clip.types?.map(\.rawValue) ?? []))
        case "dev.paste":
            // Edit > Paste, as the menu sends it.
            answer(.success(NSApp.sendAction(#selector(NSText.paste(_:)), to: webView, from: nil)))
        case "dev.drop":
            // What the window does with files dropped from the Finder, without moving the real mouse.
            dropOnBoard((args["files"] as? [String] ?? []).map { URL(fileURLWithPath: $0) }, x: args["x"] as? Double ?? 0, y: args["y"] as? Double ?? 0)
            answer(.success(boardFolder != nil))
        case "dev.fetch":
            // A calendar link that is not kept: what the page is told when it cannot be read.
            let feed = Feed(id: "dev-not-kept", name: "", url: try text("url"), color: "")
            Task { @MainActor in answer(.success(await self.feeds.refresh(feed))) }
        case "dev.read-clipboard":
            answer(.success(["cards": Self.clipboard.string(forType: Self.cardsType) ?? "", "text": Self.clipboard.string(forType: .string) ?? ""]))
        case "dev.openable":
            answer(.success((args["names"] as? [String] ?? []).map { Vault.openable(URL(fileURLWithPath: "/x/" + $0)) }))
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

        case "board.target":
            boardFolder = args["folder"] as? String
            boardPaste = boardFolder != nil && args["paste"] as? Bool == true
            answer(.success(true))
        case "board.choose":
            guard vault != nil else { throw Problem("No vault is open.") }
            let folder = try text("folder"), panel = NSOpenPanel()
            panel.allowsMultipleSelection = true
            panel.canChooseDirectories = false
            panel.message = say("Choose pictures, PDF documents or other files. They are copied into the vault, next to the board.")
            panel.prompt = say("Add to the board")
            guard panel.runModal() == .OK else { answer(.success(["cancelled": true])); return }
            let files = panel.urls
            try onDisk { try $0.bring(files, into: folder) }
        case "board.open":
            guard let vault else { throw Problem("No vault is open.") }
            let file = try vault.url(try text("path"))
            guard FileManager.default.fileExists(atPath: file.path) else { throw Problem("{0} is not in the vault any more.", file.lastPathComponent) }
            guard Vault.openable(file) else { throw Problem("Ephemeris does not open this kind of file from a board. Show it in the Finder instead.") }
            NSWorkspace.shared.open(file)
            answer(.success(true))
        case "board.copy":
            let clip = Self.clipboard
            clip.clearContents()
            clip.setString(try text("cards"), forType: Self.cardsType)
            clip.setString(try text("text"), forType: .string)
            answer(.success(true))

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
