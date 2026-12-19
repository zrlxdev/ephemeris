import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private let bridge = Bridge()
    private var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let settings = WKWebViewConfiguration()
        settings.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "ephemeris")
        settings.setURLSchemeHandler(AppScheme(bridge: bridge), forURLScheme: AppScheme.name)
        settings.websiteDataStore = .nonPersistent()
        // Without this, Tab skips every button of the page.
        settings.preferences.tabFocusesLinks = true
        #if DEV_TOOLS
        settings.userContentController.addUserScript(WKUserScript(source: "window.ephemerisTest = true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        let page = PageView(frame: .zero, configuration: settings)
        page.bridge = bridge
        webView = page
        webView.navigationDelegate = self
        webView.allowsMagnification = false
        webView.underPageBackgroundColor = Self.hull
        #if DEV_TOOLS
        webView.isInspectable = true
        #endif
        bridge.webView = webView

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 840),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Ephemeris"
        window.appearance = NSAppearance(named: .darkAqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = Self.hull
        window.minSize = NSSize(width: 420, height: 480)
        window.contentView = webView
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("main")
        NSApp.mainMenu = makeMenu()
        bridge.onLanguage = { [weak self] in NSApp.mainMenu = self?.makeMenu() }
        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { Keys.digit($0) }
        // Another keyboard was picked: the shortcuts follow it.
        DistributedNotificationCenter.default().addObserver(forName: NSNotification.Name("com.apple.Carbon.TISNotifySelectedKeyboardInputSourceChanged"), object: nil, queue: .main) { [weak self] _ in NSApp.mainMenu = self?.makeMenu() }
        webView.load(URLRequest(url: AppScheme.start))
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
        NSApp.activate()
        #if DEV_TOOLS
        DevTools.run(webView)
        #endif
    }

    private static let hull = NSColor(srgbRed: 0x08 / 255, green: 0x0d / 255, blue: 0x0e / 255, alpha: 1)

    // Closing the window quits, after the page has written any pending text.
    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitting { return .terminateLater }
        quitting = true
        var answered = false
        let finish: (Bool) -> Void = { [weak self] ok in
            guard !answered else { return }
            answered = true
            self?.quitting = ok
            NSApp.reply(toApplicationShouldTerminate: ok)
        }
        webView.callAsyncJavaScript("return window.ephemeris ? await window.ephemeris.flush() : true", arguments: [:], in: nil, in: .page) { result in
            if case .success(let value) = result, value as? Bool == false {
                let alert = NSAlert()
                alert.messageText = say("A note has not been saved")
                alert.informativeText = say("Its latest changes could not be written to the vault. If you quit now, they are lost.")
                alert.addButton(withTitle: say("Keep Ephemeris open"))
                alert.addButton(withTitle: say("Quit and lose changes"))
                finish(alert.runModal() == .alertSecondButtonReturn)
            } else { finish(true) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { finish(true) }
        return .terminateLater
    }

    // The page never leaves the app: anything else goes to the default browser.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == AppScheme.name, url.host == "app" { decisionHandler(.allow); return }
        if ["http", "https", "mailto"].contains(url.scheme ?? ""), action.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: AppScheme.start)) }

    // MARK: Menu

    @objc private func command(_ item: NSMenuItem) {
        if let id = item.representedObject as? String { bridge.send("command", id) }
    }
    @objc private func zoomIn() { webView.pageZoom = min(2, webView.pageZoom + 0.1) }
    @objc private func zoomOut() { webView.pageZoom = max(0.7, webView.pageZoom - 0.1) }
    @objc private func zoomReset() { webView.pageZoom = 1 }

    private func makeMenu() -> NSMenu {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let sub = NSMenu(title: title)
            items.forEach(sub.addItem)
            let holder = NSMenuItem()
            holder.submenu = sub
            bar.addItem(holder)
            return sub
        }
        func page(_ title: String, _ id: String, _ key: String = "", _ flags: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: #selector(command(_:)), keyEquivalent: key)
            item.keyEquivalentModifierMask = flags
            item.representedObject = id
            item.target = self
            return item
        }
        func system(_ title: String, _ action: Selector, _ key: String = "", _ flags: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = flags
            item.target = target
            return item
        }
        let line = { NSMenuItem.separator() }

        _ = menu("Ephemeris", [
            system(say("About Ephemeris"), #selector(NSApplication.orderFrontStandardAboutPanel(_:))), line(),
            page(say("Setup..."), "calendars", ","), line(),
            system(say("Hide Ephemeris"), #selector(NSApplication.hide(_:)), "h"),
            system(say("Hide Others"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            system(say("Show All"), #selector(NSApplication.unhideAllApplications(_:))), line(),
            system(say("Quit Ephemeris"), #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = menu(say("File"), [
            page(say("New Note"), "note.new", "n"), page(say("New Project, Person or Other Type..."), "object.new", "n", [.command, .option]), page(say("Today's Note"), "note.today", "d"),
            page(say("New Folder..."), "folder.new", "n", [.command, .shift]), page(say("New Event..."), "event.new", "e", [.command, .shift]), page(say("New Board..."), "board.new", "b", [.command, .shift]), line(),
            page(say("Open Vault..."), "vault.open", "o", [.command, .shift]), page(say("Create Vault..."), "vault.create"), page(say("Show Vault in Finder"), "vault.reveal"), line(),
            page(say("Rename Note..."), "note.rename", "r"), page(say("Move Note..."), "note.move", "m", [.command, .shift]),
            page(say("Edit Properties"), "note.properties"), page(say("Add to or Remove from Favourites"), "note.star", "d", [.command, .shift]), page(say("Previous Versions..."), "note.versions"),
            page(say("Archive Note"), "note.archive"), page(say("Move Note to Trash"), "note.trash", "\u{8}"), line(),
            system(say("Close Window"), #selector(NSWindow.performClose(_:)), "w"),
        ])
        _ = menu(say("Edit"), [
            system(say("Undo"), Selector(("undo:")), "z"), system(say("Redo"), Selector(("redo:")), "z", [.command, .shift]), line(),
            system(say("Cut"), #selector(NSText.cut(_:)), "x"), system(say("Copy"), #selector(NSText.copy(_:)), "c"),
            system(say("Paste"), #selector(NSText.paste(_:)), "v"), system(say("Select All"), #selector(NSText.selectAll(_:)), "a"),
        ])
        _ = menu(say("View"), [
            page(say("Galaxy"), "view.map", "1"), page(say("Notes"), "view.notes", "2"), page(say("Calendar"), "view.calendar", "3"),
            page(say("Boards"), "view.boards", "4"), page(say("Library"), "view.library", "5"), line(),
            page(say("Switch Between Read and Write"), "note.mode", "e"), page(say("Show or Hide Files"), "panel.files", Keys.sign("\\")),
            page(say("Show or Hide Details"), "panel.side", Keys.sign("\\"), [.command, .option]), line(),
            system(say("Zoom In"), #selector(zoomIn), "+", target: self), system(say("Zoom Out"), #selector(zoomOut), "-", target: self),
            system(say("Actual Size"), #selector(zoomReset), "0", target: self),
        ])
        _ = menu(say("Go"), [
            page(say("Find Notes and Commands..."), "find", "k"), page(say("Run a Command..."), "find.commands", "p", [.command, .shift]), page(say("Home"), "view.home", "h", [.command, .shift]), line(),
            page(say("Back"), "nav.back", Keys.sign("[")), page(say("Forward"), "nav.forward", Keys.sign("]")), line(),
            page(say("Explore Around This Note"), "note.around", "g", [.command, .shift]),
        ])
        NSApp.windowsMenu = menu(say("Window"), [
            system(say("Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m"), system(say("Zoom"), #selector(NSWindow.performZoom(_:))),
            system(say("Enter Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        _ = menu(say("Help"), [page(say("Keyboard Shortcuts"), "shortcuts", "/")])
        return bar
    }
}
