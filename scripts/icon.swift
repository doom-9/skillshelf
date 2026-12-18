import AppKit

let output = URL(filePath: CommandLine.arguments[1])
for points in [16, 32, 128, 256, 512] {
    for multiplier in [1, 2] {
        let size = points * multiplier
        let image = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let context = NSGraphicsContext(bitmapImageRep: image)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        let scale = CGFloat(size) / 1024
        context.cgContext.scaleBy(x: scale, y: scale)
        let square = NSBezierPath(
            roundedRect: NSRect(x: 90, y: 90, width: 844, height: 844), xRadius: 197, yRadius: 197)
        NSGradient(colors: [
            NSColor(srgbRed: 0.05, green: 0.22, blue: 0.93, alpha: 1),
            NSColor(srgbRed: 0.14, green: 0.82, blue: 1, alpha: 1),
        ])!.draw(in: square, angle: 75)
        for (offset, opacity) in [(CGFloat(-132), 0.50), (0, 0.74), (132, 1.0)] {
            let layer = NSBezierPath()
            layer.move(to: NSPoint(x: 512, y: 670 + offset))
            layer.line(to: NSPoint(x: 826, y: 512 + offset))
            layer.line(to: NSPoint(x: 512, y: 354 + offset))
            layer.line(to: NSPoint(x: 198, y: 512 + offset))
            layer.close()
            NSColor.white.withAlphaComponent(opacity).set()
            layer.lineJoinStyle = .round
            layer.lineWidth = 18
            layer.fill()
            layer.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        let suffix = multiplier == 2 ? "@2x" : ""
        let name = "icon_\(points)x\(points)\(suffix).png"
        try image.representation(using: .png, properties: [:])!.write(to: output.appending(path: name))
    }
}
