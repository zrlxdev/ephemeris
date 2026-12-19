import AppKit
import QuickLookThumbnailing
import UniformTypeIdentifiers
import WebKit

/// Serves the interface (ephemeris://app/...), the pictures of the open vault (ephemeris://vault/...)
/// and a picture of the first page of its documents, made by Quick Look (ephemeris://thumb/...).
final class AppScheme: NSObject, WKURLSchemeHandler {
    static let name = "ephemeris"
    static let start = URL(string: "ephemeris://app/index.html")!
    private let web: URL
    private unowned let bridge: Bridge
    /// Pictures that Quick Look is still making, and that the page still wants.
    private var waiting = Set<ObjectIdentifier>()

    init(bridge: Bridge) {
        self.bridge = bridge
        web = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        do {
            let path = String(url.path.dropFirst())
            let file: URL
            if url.host == "vault" || url.host == "thumb" {
                guard let vault = bridge.vault else { throw Problem("No vault") }
                file = try vault.url(path)
                if url.host == "thumb" { try thumb(of: file, for: task); return }
                guard let type = UTType(filenameExtension: file.pathExtension), type.conforms(to: .image) else { throw Problem("Not an image") }
            } else {
                guard url.host == "app", !path.split(separator: "/").contains("..") else { throw Problem("Not found") }
                file = web.appendingPathComponent(path)
            }
            let data = try Data(contentsOf: file)
            let known = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "svg": "image/svg+xml"]
            reply(task, data, known[file.pathExtension.lowercased()] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream")
        } catch {
            missing(task)
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { waiting.remove(ObjectIdentifier(task)) }

    private func reply(_ task: WKURLSchemeTask, _ data: Data, _ mime: String) {
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": mime, "Content-Length": String(data.count), "Cache-Control": "no-store"])!)
        task.didReceive(data)
        task.didFinish()
    }

    private func missing(_ task: WKURLSchemeTask) {
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
        task.didFinish()
    }

    /// The first page of a PDF, a frame of a film, the cover of a document: what Quick Look shows in the Finder.
    private func thumb(of file: URL, for task: WKURLSchemeTask) throws {
        guard Vault.openable(file), FileManager.default.fileExists(atPath: file.path) else { throw Problem("Not a document") }
        let id = ObjectIdentifier(task)
        waiting.insert(id)
        let request = QLThumbnailGenerator.Request(fileAt: file, size: CGSize(width: 480, height: 480), scale: 2, representationTypes: .thumbnail)
        QLThumbnailGenerator.shared.generateBestRepresentation(for: request) { [weak self] shot, _ in
            let png = shot.flatMap { NSBitmapImageRep(cgImage: $0.cgImage).representation(using: .png, properties: [:]) }
            DispatchQueue.main.async {
                // Once the page has stopped asking, the task may not be answered any more.
                guard let self, self.waiting.remove(id) != nil else { return }
                if let png { self.reply(task, png, "image/png") } else { self.missing(task) }
            }
        }
    }
}
