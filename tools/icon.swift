// Draws icon.png: a white cloud on blue with "DAV" under it, in Archivo
// Expanded ExtraBold (the app's display face). The cloud is Material Icons'
// "cloud" (Apache License 2.0).
// swift tools/icon.swift <ArchivoExpanded-800.ttf> icon.png
import AppKit
import CoreText

let args = CommandLine.arguments
let size: CGFloat = 256
let blue = CGColor(srgbRed: 0x3A / 255, green: 0x6E / 255, blue: 0xA5 / 255, alpha: 1)

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size),
                           bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                           colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
let ctx = NSGraphicsContext(bitmapImageRep: rep)!.cgContext
ctx.setFillColor(blue)
ctx.fill(CGRect(x: 0, y: 0, width: size, height: size))

// Layout, top-down: cloud, gap, capitals.
let cloudW: CGFloat = 136, scale = cloudW / 24, cloudH = 16 * scale
let gap: CGFloat = 22, fontSize: CGFloat = 44
let desc = (CTFontManagerCreateFontDescriptorsFromURL(URL(fileURLWithPath: args[1]) as CFURL) as! [CTFontDescriptor])[0]
let font = CTFontCreateWithFontDescriptor(desc, fontSize, nil)
let capH = CTFontGetCapHeight(font)
let top = (size - (cloudH + gap + capH)) / 2

// Material "cloud" path, 24×24 viewBox (y down), occupying y 4…20.
let x0 = (size - cloudW) / 2
func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x0 + x * scale, y: size - (top + (y - 4) * scale)) }
let cloud = CGMutablePath()
cloud.move(to: p(19.35, 10.04))
cloud.addCurve(to: p(12, 4), control1: p(18.67, 6.59), control2: p(15.64, 4))
cloud.addCurve(to: p(5.35, 8.04), control1: p(9.11, 4), control2: p(6.6, 5.64))
cloud.addCurve(to: p(0, 14), control1: p(2.34, 8.36), control2: p(0, 10.91))
cloud.addCurve(to: p(6, 20), control1: p(0, 17.31), control2: p(2.69, 20))
cloud.addLine(to: p(19, 20))
cloud.addCurve(to: p(24, 15), control1: p(21.76, 20), control2: p(24, 17.76))
cloud.addCurve(to: p(19.35, 10.04), control1: p(24, 12.36), control2: p(21.95, 10.22))
cloud.closeSubpath()
ctx.setFillColor(.white)
ctx.addPath(cloud)
ctx.fillPath()

let text = NSAttributedString(string: "DAV", attributes: [
  NSAttributedString.Key(kCTFontAttributeName as String): font,
  NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor.white,
  NSAttributedString.Key(kCTKernAttributeName as String): 2,
])
let line = CTLineCreateWithAttributedString(text)
let ink = CTLineGetImageBounds(line, ctx)
ctx.textPosition = CGPoint(x: (size - ink.width) / 2 - ink.minX, y: size - (top + cloudH + gap + capH))
CTLineDraw(line, ctx)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
