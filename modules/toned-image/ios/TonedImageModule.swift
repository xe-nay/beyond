import CoreImage
import ExpoModulesCore
import UIKit

// One picture in, the same picture in Yond's colours out, kept in Caches/toned. The colours go through a cube
// worked out here in plain sRGB, so what each colour turns into does not depend on Core Image's own (linear) space.
public class TonedImageModule: Module {
  private static let side = 33
  private let context = CIContext(options: [.cacheIntermediates: false])
  private var cubes: [String: Data] = [:]
  /// Recolouring keeps a thread waiting. Two dozen at once took every thread Swift shares out, and none came back: one at a time, on
  /// a thread of its own.
  private let work = DispatchQueue(label: "app.beyond.toned", qos: .userInitiated)

  private func file(_ key: String) -> URL {
    let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("toned", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder.appendingPathComponent(key.replacingOccurrences(of: "/", with: "_") + ".jpg")
  }

  /// What every colour of the cube turns into: the matrices in turn, each result cut to 0...1. Only called on `work`.
  private func cube(_ steps: [[Double]]) -> Data {
    let name = steps.description
    if let made = cubes[name] { return made }
    let n = Self.side
    var out = [Float](); out.reserveCapacity(n * n * n * 4)
    for b in 0..<n { for g in 0..<n { for r in 0..<n {
      var c = [Double(r), Double(g), Double(b)].map { $0 / Double(n - 1) }
      for m in steps where m.count == 12 {
        c = (0..<3).map { i in min(1, max(0, m[i * 4] * c[0] + m[i * 4 + 1] * c[1] + m[i * 4 + 2] * c[2] + m[i * 4 + 3])) }
      }
      out.append(contentsOf: [Float(c[0]), Float(c[1]), Float(c[2]), 1])
    } } }
    let data = out.withUnsafeBufferPointer { Data(buffer: $0) }
    cubes[name] = data
    return data
  }

  public func definition() -> ModuleDefinition {
    Name("TonedImage")

    Function("cached") { (key: String) -> String? in
      let f = self.file(key)
      return FileManager.default.fileExists(atPath: f.path) ? f.absoluteString : nil
    }

    AsyncFunction("tone") { (url: URL, key: String, steps: [[Double]]) async throws -> String in
      let f = self.file(key)
      if FileManager.default.fileExists(atPath: f.path) { return f.absoluteString }
      let (data, response) = try await URLSession.shared.data(from: url)
      guard (response as? HTTPURLResponse)?.statusCode ?? 200 == 200 else { throw TonedImageFailed() }
      return try await withCheckedThrowingContinuation { done in
        self.work.async { done.resume(with: Result { try self.recolour(data, steps, to: f) }) }
      }
    }
  }

  private func recolour(_ data: Data, _ steps: [[Double]], to f: URL) throws -> String {
    if FileManager.default.fileExists(atPath: f.path) { return f.absoluteString }
    guard let source = UIImage(data: data)?.cgImage, let space = CGColorSpace(name: CGColorSpace.sRGB),
          let filter = CIFilter(name: "CIColorCubeWithColorSpace") else { throw TonedImageFailed() }
    filter.setValue(CIImage(cgImage: source), forKey: kCIInputImageKey)
    filter.setValue(Self.side, forKey: "inputCubeDimension")
    filter.setValue(cube(steps), forKey: "inputCubeData")
    filter.setValue(space, forKey: "inputColorSpace")
    guard let made = filter.outputImage, let cg = context.createCGImage(made, from: made.extent, format: .RGBA8, colorSpace: space),
          let jpeg = UIImage(cgImage: cg).jpegData(compressionQuality: 0.88) else { throw TonedImageFailed() }
    try jpeg.write(to: f, options: .atomic)
    return f.absoluteString
  }
}

internal class TonedImageFailed: Exception {
  override var reason: String { "The picture could not be fetched or recoloured" }
}
