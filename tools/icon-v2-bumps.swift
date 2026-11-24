// Draws icon.png: a white cloud on blue with "DAV" cut out of it, in
// Archivo Expanded (the app's display face).
// swift tools/icon.swift <ArchivoExpanded-800.ttf> icon.png
import AppKit
import CoreText

let args = CommandLine.arguments
let size: CGFloat = 256
let blue = NSColor(srgbRed: 0x3A / 255, green: 0x6E / 255, blue: 0xA5 / 255, alpha: 1)

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size),
                           bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                           colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
blue.setFill()
NSRect(x: 0, y: 0, width: size, height: size).fill()

// Cloud: a flat base with three bumps (y grows upwards here).
let cloud = NSBezierPath()
cloud.appendRoundedRect(NSRect(x: 40, y: 72, width: 176, height: 66), xRadius: 33, yRadius: 33)
cloud.appendOval(in: NSRect(x: 64, y: 96, width: 74, height: 74))
cloud.appendOval(in: NSRect(x: 104, y: 104, width: 98, height: 98))
cloud.windingRule = .nonZero
NSColor.white.setFill()
cloud.fill()

// "DAV" in blue, centred in the base of the cloud.
// The file's internal name clashes with other Archivo cuts, so load it directly.
let desc = (CTFontManagerCreateFontDescriptorsFromURL(URL(fileURLWithPath: args[1]) as CFURL) as! [CTFontDescriptor])[0]
let font = CTFontCreateWithFontDescriptor(desc, 34, nil) as NSFont
let text = NSAttributedString(string: "DAV", attributes: [.font: font, .foregroundColor: blue, .kern: 1])
let box = text.size()
text.draw(at: NSPoint(x: (size - box.width) / 2, y: 104 - box.height / 2 + 4))
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
