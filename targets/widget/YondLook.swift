import SwiftUI

// Yond's look for everything outside the app: chrome, black steel with two corners cut off, and red.
// The colours are those of src/theme.ts; the head is the one of src/components/YondHead.tsx.

extension Color {
  init(hex: String) {
    var v: UInt64 = 0
    Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
  }
}

enum Yond {
  /// The app's own letters (Info.plist, UIAppFonts), at one size whatever the text setting: an activity has a fixed height.
  static func letters(_ size: CGFloat) -> Font { .custom("ChakraPetch-Bold", fixedSize: size) }
  static let off = Color(hex: "#2A3037")
  static let red = Color(hex: "#FF3B2A")
  static let pale = Color(hex: "#FFB09C")
  static let silver = Color(hex: "#DDE5EC")
  static let chrome = LinearGradient(stops: [
    .init(color: .white, location: 0), .init(color: Color(hex: "#B4BFCA"), location: 0.5),
    .init(color: Color(hex: "#F4F7FA"), location: 0.54), .init(color: Color(hex: "#7C8894"), location: 1),
  ], startPoint: .topLeading, endPoint: .bottom)
  static let steel = LinearGradient(colors: [Color(hex: "#1D2228"), Color(hex: "#0C0E12")], startPoint: .topLeading, endPoint: .bottomTrailing)
  static let hot = LinearGradient(stops: [
    .init(color: Color(hex: "#FF8468"), location: 0), .init(color: Color(hex: "#FF4632"), location: 0.3),
    .init(color: Color(hex: "#EC2A18"), location: 0.62), .init(color: Color(hex: "#A3170C"), location: 1),
  ], startPoint: .top, endPoint: .bottom)
  /// A rest from its end back to its start: red when it is time to work, green when it begins (restColor in src/components/Visor.tsx).
  static let heat = Gradient(stops: [
    .init(color: Color(hex: "#FF3B2A"), location: 0), .init(color: Color(hex: "#FF3B2A"), location: 0.12), .init(color: Color(hex: "#FFA22E"), location: 0.4),
    .init(color: Color(hex: "#C8F53B"), location: 0.65), .init(color: Color(hex: "#3BF58C"), location: 1),
  ])
  static let edge = LinearGradient(stops: [
    .init(color: Color(hex: "#E9EFF5"), location: 0), .init(color: Color(hex: "#4A535D"), location: 0.2),
    .init(color: Color(hex: "#1B2026"), location: 0.62), .init(color: Color(hex: "#C3CCD6"), location: 1),
  ], startPoint: .topLeading, endPoint: .bottomTrailing)
}

/// Where a plate stands in its row. Alone, it loses its top left and bottom right corners; in a row the two ends mirror
/// each other and what is between them is a plain rectangle (the same rule as src/components/Panel.tsx).
enum Place {
  case alone, left, middle, right
  static func of(_ i: Int, _ n: Int) -> Place { n < 2 ? .alone : i == 0 ? .left : i == n - 1 ? .right : .middle }
}

/// A plate with the corners of its place cut off.
struct Cut: Shape {
  var corner: CGFloat
  var place: Place = .alone
  func path(in r: CGRect) -> Path {
    let c = min(corner, r.height * 0.36)
    let tl = place == .alone || place == .left ? c : 0, tr = place == .right ? c : 0
    let br = place == .alone || place == .right ? c : 0, bl = place == .left ? c : 0
    var p = Path()
    p.addLines([
      CGPoint(x: r.minX + tl, y: r.minY), CGPoint(x: r.maxX - tr, y: r.minY), CGPoint(x: r.maxX, y: r.minY + tr),
      CGPoint(x: r.maxX, y: r.maxY - br), CGPoint(x: r.maxX - br, y: r.maxY), CGPoint(x: r.minX + bl, y: r.maxY),
      CGPoint(x: r.minX, y: r.maxY - bl), CGPoint(x: r.minX, y: r.minY + tl),
    ])
    p.closeSubpath()
    return p
  }
}

/// Points on a 26 by 26 square, joined and scaled to the frame.
private func drawn(_ loops: [[(CGFloat, CGFloat)]], in r: CGRect) -> Path {
  let k = min(r.width, r.height) / 26
  let x0 = r.midX - 13 * k, y0 = r.midY - 13 * k
  var p = Path()
  for loop in loops {
    p.addLines(loop.map { CGPoint(x: x0 + $0.0 * k, y: y0 + $0.1 * k) })
    p.closeSubpath()
  }
  return p
}
struct YondFace: Shape {
  func path(in r: CGRect) -> Path { drawn([[(7, 2.5), (19, 2.5), (22, 6.5), (21.4, 19.5), (17.4, 24), (8.6, 24), (4.6, 19.5), (4, 6.5)]], in: r) }
}
struct YondEyes: Shape {
  func path(in r: CGRect) -> Path { drawn([[(5.5, 11.5), (12, 13.6), (12, 15.6), (6.6, 14)], [(20.5, 11.5), (14, 13.6), (14, 15.6), (19.4, 14)]], in: r) }
}

/// A bar of slanted blades, side by side.
struct Blades: Shape {
  var count = 28
  func path(in r: CGRect) -> Path {
    let lean = r.height * 0.7, step = (r.width - lean) / CGFloat(count), w = step * 0.62
    var p = Path()
    for i in 0..<count {
      let x = r.minX + CGFloat(i) * step
      p.move(to: CGPoint(x: x + lean, y: r.minY))
      p.addLine(to: CGPoint(x: x + lean + w, y: r.minY))
      p.addLine(to: CGPoint(x: x + w, y: r.maxY))
      p.addLine(to: CGPoint(x: x, y: r.maxY))
      p.closeSubpath()
    }
    return p
  }
}

/// Yond with a capsule between his jaws: the supplements, beside the head of a workout and never taken for it.
struct Dose: View {
  var size: CGFloat
  var body: some View {
    ZStack {
      YondFace().fill(Yond.chrome)
      YondEyes().fill(Yond.red)
      HStack(spacing: size * 0.02) {
        Rectangle().fill(Yond.hot)
        Rectangle().fill(Color.white)
      }
      .frame(width: size * 0.4, height: size * 0.15)
      .overlay(Rectangle().stroke(Color.black, lineWidth: max(1, size * 0.045)))
      .offset(y: size * 0.24)
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

/// Black with the light of the moment coming from the corner where the head is.
struct Ground: View {
  var light: Color
  var body: some View {
    ZStack {
      Color(hex: "#07080A")
      RadialGradient(colors: [light.opacity(0.42), light.opacity(0)], center: .topLeading, startRadius: 0, endRadius: 230)
      RadialGradient(colors: [light.opacity(0.18), light.opacity(0)], center: .bottomTrailing, startRadius: 0, endRadius: 170)
    }
  }
}

/// The words of a button on a cut plate: steel, or red for the one that acts.
struct SteelKey: ViewModifier {
  var hot = false
  var place: Place = .alone
  func body(content: Content) -> some View {
    content
      .font(Yond.letters(15))
      .foregroundStyle(hot ? Color.black : Color.white)
      .frame(maxWidth: .infinity, minHeight: 30)
      .background(Cut(corner: 9, place: place).fill(hot ? Yond.hot : Yond.steel))
      .overlay(Cut(corner: 9, place: place).stroke(Yond.edge, lineWidth: 1).opacity(hot ? 0 : 1))
      .contentShape(Rectangle())
  }
}
