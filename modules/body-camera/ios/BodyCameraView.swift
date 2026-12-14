import AVFoundation
import CoreMotion
import ExpoModulesCore
import UIKit
import Vision

// The Body Studio camera: a live preview (rear camera at 1x unless `front`), and several times a second
// what the photo would look like to the checks in src/domain/capture.ts: how many people, the body
// landmarks Apple Vision finds with their confidence, the phone's tilt (CoreMotion), brightness and a
// sharpness figure. It reports; it decides nothing. Photos are written as JPEG to the temporary folder and
// handed to JavaScript, which stages and commits them (src/storage.ts).

internal final class CameraBusyException: Exception {
  override var reason: String { "A photo is already being taken" }
}
internal final class CameraNotRunningException: Exception {
  override var reason: String { "The camera is not running" }
}
internal final class PhotoFailedException: GenericException<String> {
  override var reason: String { "The photo could not be taken: \(param)" }
}

final class BodyCameraView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate {
  let onFrame = EventDispatcher()
  let onStatus = EventDispatcher()

  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "app.beyond.bodycamera.session")
  private let videoQueue = DispatchQueue(label: "app.beyond.bodycamera.video")
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private let videoOutput = AVCaptureVideoDataOutput()
  private let photoOutput = AVCapturePhotoOutput()
  private let motion = CMMotionManager()
  private let motionQueue = OperationQueue()
  private var observers: [NSObjectProtocol] = []

  // Touched on sessionQueue only.
  private var configured = false
  private var device: AVCaptureDevice?
  private var pending: Promise?

  // Touched on videoQueue only (motion updates are delivered there too).
  private var lastAnalysis: CFTimeInterval = 0
  private var roll: Double?
  private var pitch: Double?

  var analyzeFrames = true
  var front = false {
    didSet {
      if front == oldValue { return }
      // Another lens: the session is built again around it, and started again if it was running.
      sessionQueue.async { [weak self] in
        guard let self, self.configured else { return }
        if self.session.isRunning { self.session.stopRunning() }
        self.configured = false
        self.session.beginConfiguration()
        for input in self.session.inputs { self.session.removeInput(input) }
        for output in self.session.outputs { self.session.removeOutput(output) }
        self.session.commitConfiguration()
        DispatchQueue.main.async { if self.active && self.window != nil { self.start() } }
      }
    }
  }
  var active = false {
    didSet {
      if active == oldValue { return }
      if active { start() } else { stop() }
    }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    previewLayer.session = session
    // The whole frame is shown (not cropped), so the guide on screen matches the photo.
    previewLayer.videoGravity = .resizeAspect
    layer.addSublayer(previewLayer)
    motionQueue.underlyingQueue = videoQueue
    motionQueue.maxConcurrentOperationCount = 1
    observe()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewLayer.frame = bounds
  }

  // Off the screen (the screen closed, the view recycled): the camera stops and lets go of the view, so the
  // video output never keeps it (and the camera) alive, and a photo still pending is answered.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      release()
    } else if active {
      start()
    }
  }

  private func release() {
    motion.stopDeviceMotionUpdates()
    videoOutput.setSampleBufferDelegate(nil, queue: nil)
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if self.session.isRunning { self.session.stopRunning() }
      if let promise = self.pending {
        self.pending = nil
        promise.reject(CameraNotRunningException())
      }
      self.configured = false
      self.session.beginConfiguration()
      for input in self.session.inputs { self.session.removeInput(input) }
      for output in self.session.outputs { self.session.removeOutput(output) }
      self.session.commitConfiguration()
    }
  }

  deinit {
    for o in observers { NotificationCenter.default.removeObserver(o) }
    motion.stopDeviceMotionUpdates()
    videoOutput.setSampleBufferDelegate(nil, queue: nil)
    let s = session
    let p = pending
    sessionQueue.async {
      if s.isRunning { s.stopRunning() }
      p?.reject(CameraNotRunningException())
    }
  }

  // MARK: session

  private func configure() -> String? {
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    if session.canSetSessionPreset(.photo) { session.sessionPreset = .photo }
    guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: front ? .front : .back) else {
      return "unavailable"
    }
    do {
      let input = try AVCaptureDeviceInput(device: camera)
      guard session.canAddInput(input) else { return "The camera input could not be added" }
      session.addInput(input)
    } catch {
      return error.localizedDescription
    }
    device = camera
    guard session.canAddOutput(photoOutput) else { return "The photo output could not be added" }
    session.addOutput(photoOutput)
    videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
    videoOutput.alwaysDiscardsLateVideoFrames = true
    videoOutput.setSampleBufferDelegate(self, queue: videoQueue)
    guard session.canAddOutput(videoOutput) else { return "The video output could not be added" }
    session.addOutput(videoOutput)
    return nil
  }

  private func start() {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if !self.configured {
        if let problem = self.configure() {
          DispatchQueue.main.async { self.onStatus(["status": problem == "unavailable" ? "unavailable" : "error", "message": problem]) }
          return
        }
        self.configured = true
      }
      if !self.session.isRunning { self.session.startRunning() }
      let zoom = Double(self.device?.videoZoomFactor ?? 1)
      DispatchQueue.main.async {
        self.startMotion()
        self.onStatus(["status": "running", "camera": self.front ? "front" : "rear", "zoom": zoom])
      }
    }
  }

  private func stop() {
    motion.stopDeviceMotionUpdates()
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if self.session.isRunning { self.session.stopRunning() }
    }
  }

  private func startMotion() {
    guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
    motion.deviceMotionUpdateInterval = 0.1
    motion.startDeviceMotionUpdates(to: motionQueue) { [weak self] data, _ in
      guard let self, let g = data?.gravity else { return }
      // Upright in portrait, gravity points down the screen (0, -1, 0): roll is the sideways lean,
      // pitch the lean towards or away from the person.
      self.roll = atan2(g.x, -g.y) * 180 / Double.pi
      self.pitch = asin(max(-1, min(1, -g.z))) * 180 / Double.pi
    }
  }

  private func observe() {
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: .AVCaptureSessionWasInterrupted, object: session, queue: .main) { [weak self] note in
      let code = note.userInfo?["AVCaptureSessionInterruptionReasonKey"] as? Int
      let reason: String
      switch code.flatMap({ AVCaptureSession.InterruptionReason(rawValue: $0) }) {
      case .videoDeviceNotAvailableInBackground?: reason = "background"
      case .videoDeviceInUseByAnotherClient?: reason = "inUse"
      case .videoDeviceNotAvailableDueToSystemPressure?: reason = "hot"
      default: reason = "interrupted"
      }
      self?.onStatus(["status": "interrupted", "message": reason])
    })
    observers.append(center.addObserver(forName: .AVCaptureSessionInterruptionEnded, object: session, queue: .main) { [weak self] _ in
      self?.onStatus(["status": "running"])
    })
    observers.append(center.addObserver(forName: .AVCaptureSessionRuntimeError, object: session, queue: .main) { [weak self] note in
      let error = note.userInfo?[AVCaptureSessionErrorKey] as? Error
      self?.onStatus(["status": "error", "message": error?.localizedDescription ?? "Camera error"])
    })
    observers.append(center.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
      let state = ProcessInfo.processInfo.thermalState
      if state == .serious || state == .critical { self?.onStatus(["status": "interrupted", "message": "hot"]) }
    })
  }

  // MARK: frames

  private static let joints: [(VNHumanBodyPoseObservation.JointName, String)] = [
    (.nose, "nose"), (.neck, "neck"), (.leftShoulder, "leftShoulder"), (.rightShoulder, "rightShoulder"),
    (.leftHip, "leftHip"), (.rightHip, "rightHip"), (.leftAnkle, "leftAnkle"), (.rightAnkle, "rightAnkle"),
    (.leftWrist, "leftWrist"), (.rightWrist, "rightWrist"),
  ]

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    let now = CACurrentMediaTime()
    guard now - lastAnalysis >= 0.2 else { return } // five times a second is enough and keeps the phone cool
    lastAnalysis = now
    guard let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    let light = measure(pixels)
    var payload: [String: Any] = ["people": 0, "points": [String: Any](), "brightness": light.brightness, "sharpness": light.sharpness]
    if let roll { payload["roll"] = roll }
    if let pitch { payload["pitch"] = pitch }
    if analyzeFrames {
      // The sensor is landscape; in portrait the image is upright after turning it right (mirrored for the front camera).
      let handler = VNImageRequestHandler(cvPixelBuffer: pixels, orientation: front ? .leftMirrored : .right, options: [:])
      let request = VNDetectHumanBodyPoseRequest()
      if (try? handler.perform([request])) != nil {
        let bodies = request.results ?? []
        payload["people"] = bodies.count
        if let body = bodies.max(by: { $0.confidence < $1.confidence }) {
          var points: [String: Any] = [:]
          var total = 0.0
          var found = 0
          for (joint, key) in Self.joints {
            guard let p = try? body.recognizedPoint(joint), p.confidence > 0.1 else { continue }
            // Vision's origin is bottom-left; the app's is top-left.
            points[key] = ["x": Double(p.location.x), "y": Double(1 - p.location.y), "c": Double(p.confidence)]
            total += Double(p.confidence)
            found += 1
          }
          payload["points"] = points
          if found > 0 { payload["confidence"] = total / Double(found) }
        }
      }
    }
    DispatchQueue.main.async { [weak self] in self?.onFrame(payload) }
  }

  /// Mean luminance (0–1) and the mean step between neighbouring pixels (a relative sharpness figure), on a sparse grid.
  private func measure(_ pixels: CVPixelBuffer) -> (brightness: Double, sharpness: Double) {
    CVPixelBufferLockBaseAddress(pixels, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
    guard CVPixelBufferGetPlaneCount(pixels) > 0, let base = CVPixelBufferGetBaseAddressOfPlane(pixels, 0) else { return (0, 0) }
    let width = CVPixelBufferGetWidthOfPlane(pixels, 0)
    let height = CVPixelBufferGetHeightOfPlane(pixels, 0)
    let row = CVPixelBufferGetBytesPerRowOfPlane(pixels, 0)
    let luma = base.assumingMemoryBound(to: UInt8.self)
    var sum = 0
    var edges = 0
    var count = 0
    var y = 0
    while y < height {
      var x = 0
      while x < width - 1 {
        let v = Int(luma[y * row + x])
        sum += v
        edges += abs(v - Int(luma[y * row + x + 1]))
        count += 1
        x += 8
      }
      y += 8
    }
    guard count > 0 else { return (0, 0) }
    return (Double(sum) / Double(count) / 255.0, Double(edges) / Double(count))
  }

  // MARK: photo

  func capture(_ promise: Promise) {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      guard self.session.isRunning else { promise.reject(CameraNotRunningException()); return }
      guard self.pending == nil else { promise.reject(CameraBusyException()); return }
      self.pending = promise
      let settings: AVCapturePhotoSettings
      if self.photoOutput.availablePhotoCodecTypes.contains(.jpeg) {
        settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
      } else {
        settings = AVCapturePhotoSettings()
      }
      if let connection = self.photoOutput.connection(with: .video), connection.isVideoOrientationSupported {
        connection.videoOrientation = .portrait
      }
      self.photoOutput.capturePhoto(with: settings, delegate: self)
    }
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    let data = error == nil ? photo.fileDataRepresentation() : nil
    let dims = photo.resolvedSettings.photoDimensions
    sessionQueue.async { [weak self] in
      guard let self, let promise = self.pending else { return }
      self.pending = nil
      if let error {
        promise.reject(PhotoFailedException(error.localizedDescription))
        return
      }
      guard let data else {
        promise.reject(PhotoFailedException("no image data"))
        return
      }
      let url = FileManager.default.temporaryDirectory.appendingPathComponent("beyond-body-\(UUID().uuidString).jpg")
      do {
        try data.write(to: url, options: .atomic)
      } catch {
        promise.reject(PhotoFailedException(error.localizedDescription))
        return
      }
      // Sensor dimensions are landscape; the photo is portrait.
      let w = Int(min(dims.width, dims.height))
      let h = Int(max(dims.width, dims.height))
      promise.resolve([
        "uri": url.absoluteString, "width": w, "height": h, "mirrored": false,
        "camera": self.front ? "front" : "rear", "zoom": Double(self.device?.videoZoomFactor ?? 1),
      ])
    }
  }
}
