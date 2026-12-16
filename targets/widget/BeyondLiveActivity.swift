import ActivityKit
import SwiftUI
import WidgetKit

// Live session on the Lock Screen and in the Dynamic Island.
// Lifting: a dumbbell with the session time counting up. Resting: a countdown ring and the time
// left. Cardio: the activity in the phase colour with the phase time left. The clocks are drawn by
// the system, so they keep running while the app sleeps.

private typealias State = BeyondActivityAttributes.ContentState

private extension Color {
  init(hex: String) {
    var v: UInt64 = 0
    Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
  }
}

/// A rest past its end shows as over by itself: with the phone locked the app may not get to update it.
private func shown(_ s: State, stale: Bool) -> State {
  guard stale, s.mode == "rest" else { return s }
  var x = s
  x.mode = "lift"
  x.title = "Rest over"
  x.symbol = "dumbbell.fill"
  x.accent = "#C2F95C"
  x.endsAt = nil
  x.total = 0
  return x
}

private struct Clock: View {
  let state: State
  var body: some View {
    if let end = state.endsAt, end > Date() {
      Text(timerInterval: Date()...end, countsDown: true)
    } else if let start = state.startedAt {
      Text(start, style: .timer)
    } else {
      Text(state.mode == "paused" ? "Paused" : "0:00")
    }
  }
}

/// Width of a clock at a font size: room for the digits it will show and no more (a timer otherwise
/// takes all the width it is offered). A countdown only shrinks, so its starting length decides (M:SS,
/// MM:SS, H:MM:SS, HH:MM:SS up to 10 hours and past). A session clock counting up keeps running between updates without the layout being
/// redone, so from 30 minutes in it has room for the hours: past an hour, "1:10:59" no longer wraps.
private func clockWidth(_ s: State, size: CGFloat) -> CGFloat {
  let digit = size * 0.63, colon = size * 0.33
  func width(_ seconds: TimeInterval) -> CGFloat {
    if seconds >= 36000 { return 6 * digit + 2 * colon }
    if seconds >= 3600 { return 5 * digit + 2 * colon }
    if seconds >= 600 { return 4 * digit + colon }
    return 3 * digit + colon
  }
  if let end = s.endsAt, end > Date() { return width(end.timeIntervalSinceNow) + 2 }
  if let start = s.startedAt { return width(max(600, Date().timeIntervalSince(start) + 1800)) + 2 }
  return size * 3.3
}

/// A ring that drains over the countdown; a plain symbol when there is nothing to count down.
private struct Badge: View {
  let state: State
  var size: CGFloat
  var body: some View {
    let accent = Color(hex: state.accent)
    if let end = state.endsAt, end > Date(), state.total > 0 {
      ProgressView(timerInterval: end.addingTimeInterval(-state.total)...end, countsDown: true) {
        EmptyView()
      } currentValueLabel: {
        Image(systemName: state.symbol).font(.system(size: size * 0.38, weight: .bold)).foregroundStyle(accent)
      }
      .progressViewStyle(.circular)
      .tint(accent)
      .frame(width: size, height: size)
    } else {
      ZStack {
        Circle().fill(accent.opacity(0.2))
        Image(systemName: state.symbol).font(.system(size: size * 0.42, weight: .bold)).foregroundStyle(accent)
      }
      .frame(width: size, height: size)
    }
  }
}

/// −15 s, +15 s and Skip under a running rest (iOS 17: buttons in a Live Activity run an intent in the app).
private struct RestButtons: View {
  let state: State
  /// The rest's end while it still runs (the buttons name that rest), else nil.
  private var runningEnd: Date? {
    guard state.mode == "rest", let end = state.endsAt, end > Date() else { return nil }
    return end
  }
  var body: some View {
    if #available(iOS 17.0, *) {
      if let end = runningEnd {
        HStack(spacing: 8) {
          Button(intent: RestIntent(action: "minus", token: RestIntent.tokenOf(end))) {
            Text("−15 s").font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity)
          }
          .accessibilityLabel("Fifteen seconds less rest")
          Button(intent: RestIntent(action: "plus", token: RestIntent.tokenOf(end))) {
            Text("+15 s").font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity)
          }
          .accessibilityLabel("Fifteen seconds more rest")
          Button(intent: RestIntent(action: "skip", token: RestIntent.tokenOf(end))) {
            Text("Skip").font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity)
          }
          .accessibilityLabel("Skip the rest")
        }
        .buttonStyle(.bordered)
        .tint(Color(hex: state.accent))
      }
    }
  }
}

/// One figure of the next set: the value large, what it is under it.
private struct Tile: View {
  let label: String
  let value: String
  let tint: Color
  var size: CGFloat
  var body: some View {
    VStack(spacing: 0) {
      Text(value)
        .font(.system(size: size, weight: .bold, design: .rounded))
        .monospacedDigit()
        .foregroundStyle(tint)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
      Text(label)
        .font(.system(size: 10, weight: .semibold))
        .foregroundStyle(.white.opacity(0.55))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, size > 18 ? 5 : 3)
    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.white.opacity(0.08)))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(label) \(value)")
  }
}

/// The next set in four tiles across the whole width, so nothing is cut short however long the clock gets:
/// W1 (a warm-up, amber) or 2/3 (a working set), the weight, the target reps and the target RIR.
private struct SetTiles: View {
  let state: State
  var size: CGFloat = 20
  var body: some View {
    if let tag = state.setTag, !tag.isEmpty {
      let warm = state.warm == true
      let tint = warm ? Color(hex: "#FFB340") : Color(hex: state.accent)
      HStack(spacing: 6) {
        Tile(label: "SET", value: tag, tint: tint, size: size)
        Tile(label: state.loadLabel ?? "KG", value: state.setLoad ?? "—", tint: .white, size: size)
        Tile(label: state.repsLabel ?? "REPS", value: state.setReps ?? "—", tint: .white, size: size)
        Tile(label: "RIR", value: state.setRir ?? "—", tint: tint, size: size)
      }
    }
  }
}

private struct LockScreen: View {
  let state: State
  var body: some View {
    VStack(spacing: 8) {
      HStack(spacing: 12) {
        Badge(state: state, size: 36)
        VStack(alignment: .leading, spacing: 1) {
          Text(state.title).font(.headline).foregroundStyle(.white).lineLimit(1)
          Text(state.subtitle).font(.subheadline).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
        }
        Spacer(minLength: 6)
        Clock(state: state)
          .font(.system(size: 30, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(Color(hex: state.accent))
          .multilineTextAlignment(.trailing)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .frame(width: clockWidth(state, size: 30), alignment: .trailing)
      }
      SetTiles(state: state)
      RestButtons(state: state).controlSize(.small)
    }
    .padding(12)
    // The Lock Screen gives an activity about 160 pt: larger text sizes stop at Large so the rest buttons are never cut off.
    .dynamicTypeSize(...DynamicTypeSize.large)
    .activityBackgroundTint(Color.black.opacity(0.85))
    .activitySystemActionForegroundColor(.white)
  }
}

struct BeyondLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: BeyondActivityAttributes.self) { context in
      LockScreen(state: shown(context.state, stale: context.isStale))
    } dynamicIsland: { context in
      let s = shown(context.state, stale: context.isStale)
      let accent = Color(hex: s.accent)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Badge(state: s, size: 44).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Clock(state: s)
            .font(.system(size: 30, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(accent)
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(width: clockWidth(s, size: 30), alignment: .trailing)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 4) {
            Text(s.title).font(.headline).lineLimit(1)
            Text(s.subtitle).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            SetTiles(state: s, size: 16)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 4)
          .dynamicTypeSize(...DynamicTypeSize.large)
        }
      } compactLeading: {
        Image(systemName: s.symbol).font(.system(size: 14, weight: .bold)).foregroundStyle(accent)
      } compactTrailing: {
        // A timer takes all the width it is offered; sized to its digits the island stays snug.
        Clock(state: s)
          .font(.system(size: 14, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(accent)
          .multilineTextAlignment(.trailing)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
          .frame(width: clockWidth(s, size: 14), alignment: .trailing)
      } minimal: {
        Badge(state: s, size: 22)
      }
      .keylineTint(accent)
    }
  }
}
