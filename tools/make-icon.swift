// Draws the provisional app icon: the 24-hour dial, with its hand in the accent colour.
import AppKit

let out = CommandLine.arguments[1]
try FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
func color(_ hex: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}
func draw(_ pixels: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let scale = NSAffineTransform()
    scale.scale(by: CGFloat(pixels) / 1024)
    scale.concat()
    color(0x182222).setFill()
    NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186).fill()
    func spoke(_ hour: Double, _ inner: Double, _ outer: Double, _ width: CGFloat, _ stroke: NSColor) {
        let a = -Double.pi / 2 - hour / 24 * 2 * Double.pi
        let p = NSBezierPath()
        p.move(to: NSPoint(x: 512 + cos(a) * inner, y: 512 + sin(a) * inner))
        p.line(to: NSPoint(x: 512 + cos(a) * outer, y: 512 + sin(a) * outer))
        p.lineWidth = width
        stroke.setStroke()
        p.stroke()
    }
    for h in 0..<24 { spoke(Double(h), h % 6 == 0 ? 268 : 300, 336, h % 6 == 0 ? 22 : 12, color(h % 6 == 0 ? 0xe9eee9 : 0x5f7b77)) }
    let arc = NSBezierPath()
    arc.appendArc(withCenter: NSPoint(x: 512, y: 512), radius: 208, startAngle: 190, endAngle: 60, clockwise: true)
    arc.lineWidth = 44
    color(0x8fd0c0).setStroke()
    arc.stroke()
    spoke(15.5, 0, 340, 34, color(0xff6b2c))
    color(0xff6b2c).setFill()
    NSBezierPath(ovalIn: NSRect(x: 462, y: 462, width: 100, height: 100)).fill()
    return rep.representation(using: .png, properties: [:])!
}
for size in [16, 32, 128, 256, 512] {
    try draw(size).write(to: URL(fileURLWithPath: "\(out)/icon_\(size)x\(size).png"))
    try draw(size * 2).write(to: URL(fileURLWithPath: "\(out)/icon_\(size)x\(size)@2x.png"))
}
