import ActivityKit
import Foundation

// The live session shown on the Lock Screen and in the Dynamic Island. Shared by the app (RestIntent runs
// in it) and the widget; kept identical to the copy in modules/live-activity/ios, which starts and updates it.
@available(iOS 16.1, *)
struct BeyondActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var mode: String // "lift", "rest", "cardio" or "paused"
    var title: String // workout or activity name
    var subtitle: String // exercise and set, or phase and cue
    var symbol: String // SF Symbol
    var accent: String // hex colour
    var startedAt: Date? // counts up from here (lifting)
    var endsAt: Date? // counts down to here (rest, cardio phase)
    var total: Double // seconds of the countdown, for its ring
    var detail: String? = nil // the next set as one line (with tempo and range), sent for the device log; the tiles below are what is drawn
    // The next set as tiles on the Lock Screen: SET (W1 for a warm-up, 2/3 for a working set), the weight,
    // the target reps (or seconds of a hold) and the target RIR.
    var setTag: String? = nil
    var warm: Bool? = nil
    var setLoad: String? = nil
    var loadLabel: String? = nil
    var setReps: String? = nil
    var repsLabel: String? = nil
    var setRir: String? = nil
  }

  var name: String
}
