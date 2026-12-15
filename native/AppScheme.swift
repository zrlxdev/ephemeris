import Foundation
import UniformTypeIdentifiers
import WebKit

/// Serves the interface (ephemeris://app/...) and the images of the open vault (ephemeris://vault/...).
final class AppScheme: NSObject, WKURLSchemeHandler {
    static let name = "ephemeris"
    static let start = URL(string: "ephemeris://app/index.html")!
    private let web: URL
    private unowned let bridge: Bridge

    init(bridge: Bridge) {
        self.bridge = bridge
        web = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        do {
            let path = String(url.path.dropFirst())
            let file: URL
            if url.host == "vault" {
                guard let vault = bridge.vault else { throw Problem("No vault") }
                file = try vault.url(path)
                guard let type = UTType(filenameExtension: file.pathExtension), type.conforms(to: .image) else { throw Problem("Not an image") }
            } else {
                guard url.host == "app", !path.split(separator: "/").contains("..") else { throw Problem("Not found") }
                file = web.appendingPathComponent(path)
            }
            let data = try Data(contentsOf: file)
            let known = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "svg": "image/svg+xml"]
            let mime = known[file.pathExtension.lowercased()] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                            headerFields: ["Content-Type": mime, "Content-Length": String(data.count), "Cache-Control": "no-store"])!)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
