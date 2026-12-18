import AppKit

let directory = URL(filePath: CommandLine.arguments[1])
for density in [1, 2] {
    let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: 660 * density, pixelsHigh: 410 * density,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let context = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.cgContext.scaleBy(x: CGFloat(density), y: CGFloat(density))
    let bounds = CGRect(x: 0, y: 0, width: 660, height: 410)
    let blue = NSColor(srgbRed: 0.09, green: 0.38, blue: 0.90, alpha: 1)
    let ink = NSColor(srgbRed: 0.08, green: 0.16, blue: 0.31, alpha: 1)
    NSGradient(colors: [
        NSColor(srgbRed: 0.83, green: 0.94, blue: 1, alpha: 1), .white,
        NSColor(srgbRed: 0.87, green: 0.89, blue: 1, alpha: 1),
    ])!.draw(in: bounds, angle: -25)
    for y in [-74, -58, -42] {
        let wave = NSBezierPath()
        wave.move(to: NSPoint(x: -50, y: CGFloat(y + 174)))
        wave.curve(
            to: NSPoint(x: 710, y: CGFloat(y + 170)), controlPoint1: NSPoint(x: 250, y: CGFloat(y - 30)),
            controlPoint2: NSPoint(x: 410, y: CGFloat(y + 38)))
        blue.withAlphaComponent(0.12).setStroke()
        wave.lineWidth = 1.4
        wave.stroke()
    }
    func center(_ text: String, y: CGFloat, size: CGFloat, weight: NSFont.Weight, color: NSColor) {
        let attrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color,
        ]
        let width = text.size(withAttributes: attrs).width
        text.draw(at: NSPoint(x: (660 - width) / 2, y: y), withAttributes: attrs)
    }
    center("SkillShelf", y: 326, size: 34, weight: .bold, color: ink)
    center("将左侧的 App 拖到右侧的“应用程序”文件夹", y: 292, size: 16, weight: .medium, color: ink)
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 291, y: 196))
    arrow.line(to: NSPoint(x: 369, y: 196))
    arrow.move(to: NSPoint(x: 350, y: 215))
    arrow.line(to: NSPoint(x: 369, y: 196))
    arrow.line(to: NSPoint(x: 350, y: 177))
    arrow.lineJoinStyle = .round
    arrow.lineCapStyle = .round
    arrow.lineWidth = 6
    blue.setStroke()
    arrow.stroke()
    center("安装后，从“应用程序”打开 SkillShelf", y: 54, size: 14, weight: .regular, color: ink.withAlphaComponent(0.8))
    NSGraphicsContext.restoreGraphicsState()
    let filename = density == 1 ? "install.png" : "install@2x.png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: directory.appending(path: filename))
}
