import AppKit
import EventKit

/// The calendars already configured on this Mac: iCloud, Google, Outlook, Exchange, CalDAV.
final class Calendars {
    private let store = EKEventStore()
    private var observer: NSObjectProtocol?

    var access: String {
        switch EKEventStore.authorizationStatus(for: .event) {
        case .fullAccess: return "granted"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }

    func request(_ done: @escaping (String) -> Void) {
        store.requestFullAccessToEvents { [weak self] _, _ in
            DispatchQueue.main.async {
                self?.store.reset()
                done(self?.access ?? "denied")
            }
        }
    }

    func watch(_ change: @escaping () -> Void) {
        observer = NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: .main) { _ in change() }
    }

    func list() -> [[String: Any]] {
        guard access == "granted" else { return [] }
        return store.calendars(for: .event).map {
            ["id": $0.calendarIdentifier, "name": $0.title, "account": $0.source?.title ?? say("This Mac"),
             "color": Self.hex($0.color), "writable": $0.allowsContentModifications]
        }
    }

    func events(from start: Date, to end: Date) -> [[String: Any]] {
        guard access == "granted" else { return [] }
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        return store.events(matching: predicate).compactMap { event in
            guard event.status != .canceled, let from = event.startDate, let to = event.endDate, let calendar = event.calendar else { return nil }
            // EventKit ends all-day events one second before midnight; the page expects the following midnight.
            let finish = event.isAllDay ? Calendar.current.startOfDay(for: to.addingTimeInterval(1)) : to
            let floor = event.isAllDay ? Calendar.current.startOfDay(for: from) : from
            let minimum = event.isAllDay ? Calendar.current.date(byAdding: .day, value: 1, to: floor)! : floor
            return ["uid": event.calendarItemExternalIdentifier ?? event.calendarItemIdentifier,
                    "title": event.title ?? say("Untitled event"), "allDay": event.isAllDay,
                    "start": floor.timeIntervalSince1970 * 1000, "end": max(finish, minimum).timeIntervalSince1970 * 1000,
                    "calendar": calendar.calendarIdentifier, "location": event.location ?? "",
                    "notes": event.notes ?? "", "url": event.url?.absoluteString ?? "", "recurring": event.hasRecurrenceRules || event.isDetached]
        }
    }

    func create(_ args: [String: Any]) throws {
        guard access == "granted" else { throw Problem("Ephemeris has no access to your calendars.") }
        guard let id = args["calendar"] as? String, let calendar = store.calendar(withIdentifier: id), calendar.allowsContentModifications else {
            throw Problem("This calendar is read only. Pick another one.")
        }
        guard let start = args["start"] as? Double, let end = args["end"] as? Double, end >= start else { throw Problem("The event must end after it starts.") }
        let event = EKEvent(eventStore: store)
        let allDay = args["allDay"] as? Bool ?? false
        event.calendar = calendar
        event.title = args["title"] as? String
        event.isAllDay = allDay
        event.startDate = Date(timeIntervalSince1970: start / 1000)
        event.endDate = Date(timeIntervalSince1970: end / 1000 - (allDay ? 1 : 0))
        event.location = args["location"] as? String
        try store.save(event, span: .thisEvent, commit: true)
    }

    private static func hex(_ color: NSColor?) -> String {
        guard let c = color?.usingColorSpace(.sRGB) else { return "#8fd0c0" }
        return String(format: "#%02x%02x%02x", Int(round(c.redComponent * 255)), Int(round(c.greenComponent * 255)), Int(round(c.blueComponent * 255)))
    }
}
