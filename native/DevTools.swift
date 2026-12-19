#if DEV_TOOLS
import AppKit
import WebKit

/// Test hook, compiled only by `build.sh --dev`. Runs a script in the page, saves its result and a picture, then quits.
enum DevTools {
    static func run(_ webView: WKWebView) {
        let env = ProcessInfo.processInfo.environment
        guard let script = env["EPHEMERIS_SCRIPT"], let out = env["EPHEMERIS_OUT"], let code = try? String(contentsOfFile: script, encoding: .utf8) else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            webView.callAsyncJavaScript(code, arguments: ["finder": env["EPHEMERIS_FINDER"] ?? ""], in: nil, in: .page) { result in
                let report: String
                switch result {
                case .success(let value): report = value as? String ?? String(describing: value)
                case .failure(let error): report = "SCRIPT ERROR \(error)"
                }
                try? report.write(toFile: out + ".txt", atomically: true, encoding: .utf8)
                webView.takeSnapshot(with: nil) { image, _ in
                    if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff) {
                        try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: out + ".png"))
                    }
                    NSApp.terminate(nil)
                }
            }
        }
    }
}
#endif
