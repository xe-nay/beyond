import ActivityKit
import AppIntents
import Foundation
import UserNotifications

// −15 s, +15 s or Skip, pressed on the rest countdown of the Lock Screen. iOS runs it inside the app (without
// opening it). The press names the rest it was made on (`token`: the rest's end, in ms), so a press repeated
// or delivered late changes nothing once that rest has moved on. The countdown is changed here at once (the
// Lock Screen must answer even while the app's code is asleep); the press is kept for the app, whose single
// rest timer (store.restPress) applies it with the same rule and then updates the activity itself.
// The "Rest over" alert (sound.ts, id beyond-rest-end, scheduled while the app cannot stay awake) is moved by
// the same amount or cancelled here too, so it never sounds at the old time.
@available(iOS 17.0, *)
struct RestIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Change the rest"
  static var isDiscoverable: Bool = false

  @Parameter(title: "Action") var action: String // "minus", "plus" or "skip"
  @Parameter(title: "Rest") var token: Int

  init() {}
  init(action: String, token: Int) {
    self.action = action
    self.token = token
  }

  static func tokenOf(_ end: Date) -> Int { Int((end.timeIntervalSince1970 * 1000).rounded()) }

  func perform() async throws -> some IntentResult {
    let now = Date()
    let pressedAt = Int((now.timeIntervalSince1970 * 1000).rounded())
    // One key per press: no read-modify-write that a second tap or the app's read could race with.
    UserDefaults.standard.set("\(action)|\(token)|\(pressedAt)", forKey: "beyond.restPress.\(pressedAt).\(UUID().uuidString)")
    NotificationCenter.default.post(name: Notification.Name("BeyondRestPress"), object: nil)
    var newEnd: Date? = nil
    for activity in Activity<BeyondActivityAttributes>.activities {
      var s = activity.content.state
      // The same rule as the app: only the rest that was showing, and only while it was still running.
      guard s.mode == "rest", let end = s.endsAt, Self.tokenOf(end) == token, end > now else { continue }
      if action == "skip" {
        newEnd = now
        s.endsAt = now
        await activity.update(ActivityContent(state: s, staleDate: now, relevanceScore: 100))
      } else {
        let delta: Double = action == "minus" ? -15 : 15
        let next = max(now, Date(timeIntervalSince1970: Double(token) / 1000 + delta))
        s.endsAt = next
        newEnd = next
        s.total = max(1, s.total + delta)
        await activity.update(ActivityContent(state: s, staleDate: next, relevanceScore: 100))
      }
    }
    if let end = newEnd { await Self.moveAlert(skip: action == "skip", end: end, now: now) }
    return .result()
  }

  /// Cancels the pending "Rest over" alert (Skip) or sets it again for the rest's new end. It fires `lead`
  /// seconds before the end (its countdown sound, kept in the notification's data by sound.ts): the time is
  /// worked out from the end, never read back from the trigger (an interval trigger does not keep its due time).
  /// One that would fire now fires in 1 s.
  private static func moveAlert(skip: Bool, end: Date, now: Date) async {
    let center = UNUserNotificationCenter.current()
    let id = "beyond-rest-end"
    guard let request = await center.pendingNotificationRequests().first(where: { $0.identifier == id }) else { return }
    center.removePendingNotificationRequests(withIdentifiers: [id])
    guard !skip else { return }
    let lead = (request.content.userInfo["lead"] as? NSNumber)?.doubleValue ?? 0
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, end.addingTimeInterval(-lead).timeIntervalSince(now)), repeats: false)
    try? await center.add(UNNotificationRequest(identifier: id, content: request.content, trigger: trigger))
  }
}
