import AppKit
import Carbon

/// Keyboards differ: AZERTY gives digits only with Shift, and [ ] \ only with Option and Shift.
/// The shortcuts stay at the same place under the fingers, and are shown with the sign printed on that key.
enum Keys {
    private static let places: [UInt16: String] = [18: "1", 19: "2", 20: "3", 21: "4", 23: "5", 29: "0", 33: "[", 30: "]", 42: "\\"]
    // Signs that other shortcuts need where they are: on a German keyboard, the key at the place of ] gives +.
    private static let taken: Set<String> = ["+", "-", "=", ",", "/"]

    /// The sign a key gives without Shift or Option on the keyboard in use.
    private static func printed(_ code: UInt16) -> String? {
        guard let source = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue(),
              let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return nil }
        let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
        var dead: UInt32 = 0, length = 0, out = [UniChar](repeating: 0, count: 4)
        let status = data.withUnsafeBytes { UCKeyTranslate($0.bindMemory(to: UCKeyboardLayout.self).baseAddress!, code, UInt16(kUCKeyActionDisplay), 0, UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysMask), &dead, 4, &length, &out) }
        guard status == noErr, length > 0 else { return nil }
        return String(utf16CodeUnits: out, count: length)
    }

    /// [ ] and \ as this keyboard shows them: ^ $ and ` on a French one.
    static func sign(_ wanted: String) -> String {
        guard ["[", "]", "\\"].contains(wanted), let code = places.first(where: { $0.value == wanted })?.key,
              let here = printed(code), here != wanted, !taken.contains(here), here.rangeOfCharacter(from: .alphanumerics) == nil else { return wanted }
        return here
    }

    static var signs: [String: String] { ["[", "]", "\\"].reduce(into: [:]) { $0[$1] = sign($1) } }

    /// Command with the key of a digit counts as that digit, whatever the keyboard prints without Shift.
    static func digit(_ event: NSEvent) -> NSEvent {
        guard event.modifierFlags.intersection([.command, .shift, .option, .control]) == .command, let digit = places[event.keyCode], Int(digit) != nil,
              let typed = event.charactersIgnoringModifiers, typed != digit, typed.rangeOfCharacter(from: .decimalDigits) == nil else { return event }
        return NSEvent.keyEvent(with: .keyDown, location: event.locationInWindow, modifierFlags: event.modifierFlags, timestamp: event.timestamp, windowNumber: event.windowNumber,
                                context: nil, characters: digit, charactersIgnoringModifiers: digit, isARepeat: event.isARepeat, keyCode: event.keyCode) ?? event
    }
}
