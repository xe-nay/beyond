import AVFoundation
import CryptoKit
import ExpoModulesCore
import UIKit
import Vision

internal final class ImageReadException: GenericException<String> {
  override var reason: String { "The image could not be read: \(param)" }
}

// Body Studio's native side: camera permission, the camera view (BodyCameraView.swift), file checksums,
// and copies of a photo made for sharing (no metadata, optionally faces pixelated). Originals are never changed.
public class BodyCameraModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BodyCamera")

    Function("isAvailable") { () -> Bool in
      AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil
    }

    Function("permissionStatus") { () -> String in
      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .authorized: return "granted"
      case .denied: return "denied"
      case .restricted: return "restricted"
      default: return "undetermined"
      }
    }

    AsyncFunction("requestPermission") { (promise: Promise) in
      AVCaptureDevice.requestAccess(for: .video) { granted in promise.resolve(granted) }
    }

    /// SHA-256 of a file (hex), to check a photo or a backup file is intact.
    AsyncFunction("sha256") { (uri: String) throws -> String in
      let url = BodyCameraModule.fileURL(uri)
      let data = try Data(contentsOf: url, options: .mappedIfSafe)
      return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// Size of an image as displayed (EXIF orientation applied).
    AsyncFunction("imageSize") { (uri: String) throws -> [String: Int] in
      guard let image = UIImage(contentsOfFile: BodyCameraModule.fileURL(uri).path) else { throw ImageReadException(uri) }
      return ["width": Int(image.size.width * image.scale), "height": Int(image.size.height * image.scale)]
    }

    /// A copy for sharing: drawn upright, re-encoded (no EXIF, no location), faces pixelated when asked.
    // Returns the copy and how many faces were pixelated, so the app can warn when none was found.
    AsyncFunction("shareCopy") { (uri: String, blurFaces: Bool) throws -> [String: Any] in
      guard let source = UIImage(contentsOfFile: BodyCameraModule.fileURL(uri).path) else { throw ImageReadException(uri) }
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      let size = CGSize(width: source.size.width * source.scale, height: source.size.height * source.scale)
      let upright = UIGraphicsImageRenderer(size: size, format: format).image { _ in source.draw(in: CGRect(origin: .zero, size: size)) }
      var faces: [CGRect] = []
      if blurFaces, let cg = upright.cgImage {
        let request = VNDetectFaceRectanglesRequest()
        try VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
        for face in request.results ?? [] {
          let b = face.boundingBox
          let rect = CGRect(x: b.minX * size.width, y: (1 - b.maxY) * size.height, width: b.width * size.width, height: b.height * size.height)
          faces.append(rect.insetBy(dx: -rect.width * 0.3, dy: -rect.height * 0.3).intersection(CGRect(origin: .zero, size: size)))
        }
      }
      let out = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
        upright.draw(at: .zero)
        guard let cg = upright.cgImage else { return }
        for rect in faces where !rect.isEmpty {
          guard let crop = cg.cropping(to: rect) else { continue }
          // Pixelate: shrink to a few blocks, then draw back without smoothing.
          let tiny = CGSize(width: 8, height: max(1, 8 * rect.height / max(rect.width, 1)))
          let small = UIGraphicsImageRenderer(size: tiny, format: format).image { _ in UIImage(cgImage: crop).draw(in: CGRect(origin: .zero, size: tiny)) }
          ctx.cgContext.interpolationQuality = .none
          small.draw(in: rect)
        }
      }
      guard let data = out.jpegData(compressionQuality: 0.9) else { throw ImageReadException(uri) }
      let url = FileManager.default.temporaryDirectory.appendingPathComponent("beyond-share-\(UUID().uuidString).jpg")
      try data.write(to: url, options: .atomic)
      return ["uri": url.absoluteString, "faces": faces.filter { !$0.isEmpty }.count]
    }

    /// A folder: excluded from iCloud backup. A file: complete protection (unreadable while the phone is locked).
    AsyncFunction("protect") { (uri: String, file: Bool) throws -> Bool in
      var url = BodyCameraModule.fileURL(uri)
      if file {
        try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
      } else {
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
      }
      return true
    }

    View(BodyCameraView.self) {
      Events("onFrame", "onStatus")

      Prop("active") { (view: BodyCameraView, active: Bool) in
        view.active = active
      }

      Prop("analyze") { (view: BodyCameraView, analyze: Bool) in
        view.analyzeFrames = analyze
      }

      Prop("front") { (view: BodyCameraView, front: Bool) in
        view.front = front
      }

      AsyncFunction("capture") { (view: BodyCameraView, promise: Promise) in
        view.capture(promise)
      }
    }
  }

  private static func fileURL(_ uri: String) -> URL {
    if let url = URL(string: uri), url.isFileURL { return url }
    return URL(fileURLWithPath: uri)
  }
}
