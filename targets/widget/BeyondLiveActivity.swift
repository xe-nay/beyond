import ActivityKit
import SwiftUI
import WidgetKit

// Live session on the Lock Screen and in the Dynamic Island.
// Lifting: Yond's head, his eyes burning, with the session time beside it. Resting: his head is a level that sinks
// as the rest runs out and a bar of blades goes out one by one, the green first and the red last. Cardio: the same in the
// phase colour. The clocks, the level and the blades are drawn by the system, so they keep running while the app sleeps.

private typealias State = BeyondActivityAttributes.ContentState

/// A rest past its end shows as over by itself: with the phone locked the app may not get to update it.
private func shown(_ s: State, stale: Bool) -> State {
  guard stale, s.mode == "rest" else { return s }
  var x = s
  x.mode = "lift"
  x.title = "Rest over"
  x.symbol = "dumbbell.fill"
  x.accent = "#DDE5EC"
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

/// What a countdown colours: a rest runs from green down to red, a phase of cardio keeps its colour. Laid over a white bar on dark.
private struct Heat: ViewModifier {
  let state: State
  var up = false
  func body(content: Content) -> some View {
    content
      .overlay {
        if state.mode == "rest" {
          LinearGradient(gradient: Yond.heat, startPoint: up ? .bottom : .leading, endPoint: up ? .top : .trailing).blendMode(.multiply)
        } else {
          Color(hex: state.accent).blendMode(.multiply)
        }
      }
      .compositingGroup()
  }
}

/// Yond's head. Working: chrome with red eyes. While a countdown runs: dark, filled with its colour from the chin up to what is left.
private struct Badge: View {
  let state: State
  var size: CGFloat
  var body: some View {
    ZStack {
      if let end = state.endsAt, end > Date(), state.total > 0 {
        YondFace().fill(Yond.off)
        // The system's own countdown bar, stood up and cut to the head: the one thing it animates by itself.
        ProgressView(timerInterval: end.addingTimeInterval(-state.total)...end, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
          .progressViewStyle(.linear)
          .tint(.white)
          .frame(width: size, height: size)
          .scaleEffect(x: 1, y: 14)
          .rotationEffect(.degrees(-90))
          .frame(width: size, height: size)
          .modifier(Heat(state: state, up: true))
          .mask(YondFace())
        YondEyes().fill(.white)
      } else {
        YondFace().fill(Yond.chrome).opacity(state.mode == "paused" ? 0.55 : 1)
        YondEyes().fill(state.mode == "paused" ? Color.black : Yond.red)
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

/// What is left of a rest or a phase: a bar of blades that go out by themselves.
private struct Drain: View {
  let state: State
  var body: some View {
    if let end = state.endsAt, end > Date(), state.total > 0 {
      ProgressView(timerInterval: end.addingTimeInterval(-state.total)...end, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
        .progressViewStyle(.linear)
        .tint(.white)
        .scaleEffect(x: 1, y: 6)
        .frame(height: 8)
        .background(Yond.off)
        .modifier(Heat(state: state))
        .mask(Blades())
        .accessibilityHidden(true)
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
            Text("−15 s").modifier(SteelKey(place: .left))
          }
          .accessibilityLabel("Fifteen seconds less rest")
          Button(intent: RestIntent(action: "plus", token: RestIntent.tokenOf(end))) {
            Text("+15 s").modifier(SteelKey(place: .middle))
          }
          .accessibilityLabel("Fifteen seconds more rest")
          Button(intent: RestIntent(action: "skip", token: RestIntent.tokenOf(end))) {
            Text("Skip").modifier(SteelKey(hot: true, place: .right))
          }
          .accessibilityLabel("Skip the rest")
        }
        .buttonStyle(.plain)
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
  var place: Place = .middle
  var body: some View {
    VStack(spacing: 0) {
      Text(value)
        .font(Yond.letters(size))
        .monospacedDigit()
        .foregroundStyle(tint)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
      Text(label)
        .font(.system(size: 9, weight: .semibold))
        .foregroundStyle(.white.opacity(0.55))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 3)
    .background(Cut(corner: 9, place: place).fill(Yond.steel))
    .overlay(Cut(corner: 9, place: place).stroke(Yond.edge, lineWidth: 1))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(label) \(value)")
  }
}

/// The next set in four tiles across the whole width, so nothing is cut short however long the clock gets:
/// W1 (a warm-up, pale red) or 2/3 (a working set), the weight, the target reps and the target RIR.
private struct SetTiles: View {
  let state: State
  var size: CGFloat = 18
  var body: some View {
    if let tag = state.setTag, !tag.isEmpty {
      let warm = state.warm == true
      let tint = warm ? Color(hex: "#FFB09C") : Color(hex: state.accent)
      HStack(spacing: 6) {
        Tile(label: "SET", value: tag, tint: tint, size: size, place: .left)
        Tile(label: state.loadLabel ?? "KG", value: state.setLoad ?? "—", tint: .white, size: size)
        Tile(label: state.repsLabel ?? "REPS", value: state.setReps ?? "—", tint: .white, size: size)
        Tile(label: "RIR", value: state.setRir ?? "—", tint: tint, size: size, place: .right)
      }
    }
  }
}

/// The time of the moment, large.
private struct BigClock: View {
  let state: State
  var size: CGFloat
  var side: Alignment = .trailing
  var body: some View {
    Clock(state: state)
      .font(Yond.letters(size))
      .monospacedDigit()
      .foregroundStyle(state.mode == "rest" ? Color.white : Color(hex: state.accent))
      .multilineTextAlignment(side == .leading ? .leading : .trailing)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      .frame(width: clockWidth(state, size: size), alignment: side)
  }
}

private struct LockScreen: View {
  let state: State
  var body: some View {
    VStack(spacing: 6) {
      HStack(spacing: 10) {
        Badge(state: state, size: 38)
        BigClock(state: state, size: 34, side: .leading)
        Spacer(minLength: 6)
        VStack(alignment: .trailing, spacing: 0) {
          Text(state.title).font(Yond.letters(17)).foregroundStyle(.white).lineLimit(1)
          Text(state.subtitle).font(.system(size: 13)).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
        }
      }
      .frame(height: 38)
      Drain(state: state)
      SetTiles(state: state)
      RestButtons(state: state)
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 9)
    // The Lock Screen gives an activity about 160 pt: larger text sizes stop at Large so the rest buttons are never cut off.
    .dynamicTypeSize(...DynamicTypeSize.large)
    .background(Ground(light: state.mode == "lift" ? Color(hex: "#7C8894") : Color(hex: state.accent)))
    .activityBackgroundTint(Color(hex: "#07080A"))
    .activitySystemActionForegroundColor(.white)
  }
}

struct BeyondLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: BeyondActivityAttributes.self) { context in
      LockScreen(state: shown(context.state, stale: context.isStale))
    } dynamicIsland: { context in
      let s = shown(context.state, stale: context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Badge(state: s, size: 42).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          BigClock(state: s, size: 32).frame(height: 42)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
              Text(s.title).font(Yond.letters(16)).layoutPriority(1)
              Text(s.subtitle).font(.system(size: 13)).foregroundStyle(.secondary)
            }
            .lineLimit(1)
            Drain(state: s)
            SetTiles(state: s, size: 16)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 4)
          .dynamicTypeSize(...DynamicTypeSize.large)
        }
      } compactLeading: {
        Badge(state: s, size: 23)
      } compactTrailing: {
        // A timer takes all the width it is offered; sized to its digits the island stays snug.
        BigClock(state: s, size: 15)
      } minimal: {
        Badge(state: s, size: 23)
      }
      .keylineTint(Color(hex: s.accent))
    }
  }
}
