import AppKit
import WebKit

/// The view of the page. When a board asks for them, ⌘V and files dropped from the Finder become cards.
final class PageView: WKWebView {
    weak var bridge: Bridge?

    // Edit > Paste. The clipboard is read during the paste itself, as macOS expects, so it asks no question.
    @objc func paste(_ sender: Any?) {
        if let bridge, bridge.boardPaste { bridge.pasteOnBoard(); return }
        // Otherwise the paste of the web view itself, as before.
        let action = #selector(NSText.paste(_:))
        guard let own = class_getMethodImplementation(WKWebView.self, action) else { return }
        typealias Paste = @convention(c) (AnyObject, Selector, AnyObject?) -> Void
        unsafeBitCast(own, to: Paste.self)(self, action, sender as AnyObject?)
    }

    override func validateUserInterfaceItem(_ item: NSValidatedUserInterfaceItem) -> Bool {
        if item.action == #selector(NSText.paste(_:)), bridge?.boardPaste == true { return true }
        return super.validateUserInterfaceItem(item)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let done = super.performDragOperation(sender)
        if let bridge, bridge.boardFolder != nil,
           let files = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL], !files.isEmpty {
            // Where it was dropped, in the units of the page.
            let spot = convert(sender.draggingLocation, from: nil)
            bridge.dropOnBoard(files, x: spot.x / pageZoom, y: (isFlipped ? spot.y : bounds.height - spot.y) / pageZoom)
        }
        return done
    }
}
