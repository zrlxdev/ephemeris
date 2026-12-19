import AppKit
import Network
import os

/// Calendar links (iCal addresses). Read only. The last good copy is kept for offline use.
final class Feeds {
    private let cache: URL
    private let session: URLSession
    private static let limit = 20 * 1024 * 1024
    private let network = NWPathMonitor()
    // Written by the network watcher, read by downloads away from the main thread.
    private let reachable = OSAllocatedUnfairLock(initialState: true)
    private var online: Bool { reachable.withLock { $0 } }
    private var woke: NSObjectProtocol?

    /// A network that is missing for a while, as when the Mac has just woken up. Worth trying again soon.
    private struct Passing: LocalizedError {
        let problem: Problem
        var errorDescription: String? { problem.message }
    }

    init(folder: URL) {
        cache = folder.appendingPathComponent("feeds", isDirectory: true)
        try? FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 60
        config.httpAdditionalHeaders = ["User-Agent": "Ephemeris/1.0", "Accept": "text/calendar, */*;q=0.5"]
        session = URLSession(configuration: config)
    }

    static func address(_ text: String) throws -> URL {
        var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        for scheme in ["webcals://", "webcal://"] where value.lowercased().hasPrefix(scheme) { value = "https://" + value.dropFirst(scheme.count) }
        guard let url = URL(string: value), let host = url.host, !host.isEmpty else { throw Problem("This is not a calendar address. It should start with https:// or webcal://") }
        guard url.scheme?.lowercased() == "https" else { throw Problem("Only secure addresses work here (https:// or webcal://).") }
        return url
    }

    private func file(_ id: String) -> URL { cache.appendingPathComponent(id + ".ics") }

    func download(_ url: URL) async throws -> String {
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(from: url) } catch let error as URLError {
            switch error.code {
            case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff: throw Passing(problem: Problem("This Mac is offline."))
            case .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost: throw Passing(problem: Problem(online ? "No server answers at {0}." : "This Mac is offline.", url.host ?? url.absoluteString))
            case .timedOut: throw Passing(problem: Problem("The calendar server took too long to answer."))
            default: throw Problem("The calendar could not be downloaded: {0}", error.localizedDescription)
            }
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 || status == 403 { throw Problem("This calendar is private. Copy its secret or published iCal address instead.") }
        if status == 404 || status == 410 { throw Problem("There is no calendar at this address any more.") }
        guard (200..<300).contains(status) else { throw Problem("The calendar server answered with error {0}.", String(status)) }
        guard data.count <= Self.limit else { throw Problem("This calendar is larger than 20 MB.") }
        guard let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1), text.contains("BEGIN:VCALENDAR") else {
            throw Problem("This address opens a web page, not a calendar. Look for the iCal or .ics address.")
        }
        return text
    }

    func keep(_ text: String, for id: String) {
        try? Data(text.utf8).write(to: file(id), options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file(id).path)
    }

    /// Calls `back` when the Mac is on a network again, or has woken up, so that calendars do not wait for the next round.
    func watch(_ back: @escaping () -> Void) {
        network.pathUpdateHandler = { [weak self] path in
            let now = path.status == .satisfied
            guard let self else { return }
            let was = self.reachable.withLock { old in defer { old = now }; return old }
            if now && !was { DispatchQueue.main.async(execute: back) }
        }
        network.start(queue: DispatchQueue(label: "ephemeris.network"))
        // The network often comes back a few seconds after the Mac wakes: if it is not there yet, the line above calls back.
        woke = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if self?.online == true { back() } }
        }
    }

    func refresh(_ feed: Feed) async -> [String: Any] {
        do {
            let url = try Self.address(feed.url)
            let text: String
            // A connection cut short is tried once more at once: it is often the network changing under it.
            do { text = try await download(url) } catch is Passing where online { try await Task.sleep(for: .seconds(2)); text = try await download(url) }
            keep(text, for: feed.id)
            return ["text": text]
        } catch {
            var result: [String: Any] = ["error": error.localizedDescription]
            if error is Passing { result["retry"] = true }
            if let saved = try? String(contentsOf: file(feed.id), encoding: .utf8) { result["text"] = saved }
            return result
        }
    }

    func forget(_ id: String) { try? FileManager.default.removeItem(at: file(id)) }
}
