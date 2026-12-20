import AVFoundation
import CryptoKit
import ExpoModulesCore
import Photos
import UIKit
import Vision

internal final class ImageReadException: GenericException<String> {
  override var reason: String { "The image could not be read: \(param)" }
}

// Body Studio's native side: camera permission, the camera view (BodyCameraView.swift), file checksums,
// copies of a photo made for sharing or saving to Photos (no metadata, optionally the head pixelated), and
// the head hidden in a photo just taken, when chosen. Photos are otherwise never changed.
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

    /// A copy for sharing: drawn upright, re-encoded (no EXIF, no location), the head pixelated when asked.
    // Returns the copy and how many heads were pixelated, so the app can warn when none was found.
    AsyncFunction("shareCopy") { (uri: String, blurFaces: Bool) throws -> [String: Any] in
      let (data, heads) = try BodyCameraModule.cleanCopy(uri, hide: blurFaces)
      let url = FileManager.default.temporaryDirectory.appendingPathComponent("beyond-share-\(UUID().uuidString).jpg")
      try data.write(to: url, options: .atomic)
      return ["uri": url.absoluteString, "faces": heads]
    }

    /// The head hidden in the photo itself, right after it is taken (front, side or back): the file is
    /// replaced by an upright copy without metadata, the head pixelated. Returns how many heads were found.
    AsyncFunction("hideFace") { (uri: String) throws -> Int in
      let (data, heads) = try BodyCameraModule.cleanCopy(uri, hide: true)
      try data.write(to: BodyCameraModule.fileURL(uri), options: [.atomic, .completeFileProtection])
      return heads
    }

    /// A copy saved to the Photos library (asks for add-only access the first time): upright, no
    /// metadata, the head pixelated when asked. Returns how many heads were pixelated.
    AsyncFunction("saveToPhotos") { (uri: String, blurFaces: Bool, promise: Promise) in
      do {
        let (data, heads) = try BodyCameraModule.cleanCopy(uri, hide: blurFaces)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("beyond-photo-\(UUID().uuidString).jpg")
        try data.write(to: url, options: .atomic)
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
          guard status == .authorized || status == .limited else {
            try? FileManager.default.removeItem(at: url)
            promise.reject("E_PHOTOS_DENIED", "Photos access was not given")
            return
          }
          PHPhotoLibrary.shared().performChanges({
            PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url)
          }) { ok, error in
            try? FileManager.default.removeItem(at: url)
            if ok { promise.resolve(heads) } else { promise.reject("E_PHOTOS_SAVE", error?.localizedDescription ?? "The photo could not be saved") }
          }
        }
      } catch {
        promise.reject("E_PHOTOS_SAVE", error.localizedDescription)
      }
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

  /// The photo upright, re-encoded as JPEG (no EXIF, no location), heads pixelated when asked.
  private static func cleanCopy(_ uri: String, hide: Bool) throws -> (Data, Int) {
    guard let source = UIImage(contentsOfFile: fileURL(uri).path) else { throw ImageReadException(uri) }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    let size = CGSize(width: source.size.width * source.scale, height: source.size.height * source.scale)
    let upright = UIGraphicsImageRenderer(size: size, format: format).image { _ in source.draw(in: CGRect(origin: .zero, size: size)) }
    let heads = hide ? (upright.cgImage.map { headRects($0, size) } ?? []) : []
    let out = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
      upright.draw(at: .zero)
      guard let cg = upright.cgImage else { return }
      for rect in heads {
        guard let crop = cg.cropping(to: rect) else { continue }
        // Pixelate: shrink to a few blocks, then draw back without smoothing.
        let tiny = CGSize(width: 8, height: max(1, 8 * rect.height / max(rect.width, 1)))
        let small = UIGraphicsImageRenderer(size: tiny, format: format).image { _ in UIImage(cgImage: crop).draw(in: CGRect(origin: .zero, size: tiny)) }
        ctx.cgContext.interpolationQuality = .none
        small.draw(in: rect)
      }
    }
    guard let data = out.jpegData(compressionQuality: 0.92) else { throw ImageReadException(uri) }
    return (data, heads.count)
  }

  /// Where the heads are, in pixels: faces Vision finds (facing the camera), and heads placed from the body
  /// pose (nose, eyes, ears; else above the neck by the shoulders' width), so sides and backs are covered too.
  private static func headRects(_ cg: CGImage, _ size: CGSize) -> [CGRect] {
    let bounds = CGRect(origin: .zero, size: size)
    let px = { (p: CGPoint) in CGPoint(x: p.x * size.width, y: (1 - p.y) * size.height) }
    var out: [CGRect] = []
    let faces = VNDetectFaceRectanglesRequest()
    let pose = VNDetectHumanBodyPoseRequest()
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([faces, pose])
    for face in faces.results ?? [] {
      let b = face.boundingBox
      let rect = CGRect(x: b.minX * size.width, y: (1 - b.maxY) * size.height, width: b.width * size.width, height: b.height * size.height)
      out.append(rect.insetBy(dx: -rect.width * 0.35, dy: -rect.height * 0.45))
    }
    for body in pose.results ?? [] {
      guard let points = try? body.recognizedPoints(.all) else { continue }
      let seen = { (j: VNHumanBodyPoseObservation.JointName) -> CGPoint? in
        guard let p = points[j], p.confidence > 0.15 else { return nil }
        return px(p.location)
      }
      let head = [VNHumanBodyPoseObservation.JointName.nose, .leftEye, .rightEye, .leftEar, .rightEar].compactMap(seen)
      let neck = seen(.neck)
      let shoulders = [seen(.leftShoulder), seen(.rightShoulder)].compactMap { $0 }
      let shoulderWidth = shoulders.count == 2 ? hypot(shoulders[0].x - shoulders[1].x, shoulders[0].y - shoulders[1].y) : 0
      // A head is about as wide as half the shoulders, a little taller than wide; never smaller than 8% of the photo.
      let width = max(shoulderWidth * 0.62, size.width * 0.08, head.count >= 2 ? (head.map(\.x).max()! - head.map(\.x).min()!) * 2.2 : 0)
      var centre: CGPoint?
      if !head.isEmpty {
        centre = CGPoint(x: head.map(\.x).reduce(0, +) / CGFloat(head.count), y: head.map(\.y).reduce(0, +) / CGFloat(head.count))
      } else if let n = neck {
        // From behind: the head sits above the neck by about half the shoulders' width.
        centre = CGPoint(x: n.x, y: n.y - max(shoulderWidth * 0.5, size.height * 0.05))
      }
      guard let c = centre else { continue }
      let h = width * 1.35
      out.append(CGRect(x: c.x - width / 2, y: c.y - h * 0.55, width: width, height: h))
    }
    return out.map { $0.intersection(bounds) }.filter { !$0.isEmpty && $0.width >= 2 && $0.height >= 2 }
  }

  private static func fileURL(_ uri: String) -> URL {
    if let url = URL(string: uri), url.isFileURL { return url }
    return URL(fileURLWithPath: uri)
  }
}
