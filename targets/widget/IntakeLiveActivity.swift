import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// The daily intake reminder: what to take and when, on the Lock Screen and in the Dynamic Island, with
// Taken and Skip (iOS 17+). At the due time it turns to "Due now" by itself (its stale date), since the
// app may not be running to update it.

private struct Due: View {
  let state: IntakeActivityAttributes.ContentState
  let stale: Bool
  var size: CGFloat
  var body: some View {
    Group {
      if stale || state.dueAt <= Date() {
        Text("Now").foregroundStyle(Yond.red)
      } else {
        Text(state.dueAt, style: .time).foregroundStyle(Yond.silver)
      }
    }
    .font(Yond.letters(size))
    .monospacedDigit()
    .lineLimit(1)
    .minimumScaleFactor(0.6)
  }
}

private struct Answers: View {
  let slot: String
  var body: some View {
    if #available(iOS 17.0, *) {
      HStack(spacing: 8) {
        Button(intent: IntakeAnswerIntent(slot: slot, answer: "skip")) {
          Text("Skip").modifier(SteelKey(place: .left))
        }
        Button(intent: IntakeAnswerIntent(slot: slot, answer: "taken")) {
          Label("Taken", systemImage: "checkmark").modifier(SteelKey(hot: true, place: .right))
        }
      }
      .buttonStyle(.plain)
    } else {
      Text("Open Beyond to tick it").font(.footnote).foregroundStyle(.secondary)
    }
  }
}

/// What to take, in tiles as those of the next set: the dose large, its name under it. More than three: the last tile counts the rest.
private struct Doses: View {
  let items: [String]
  private var tiles: [(dose: String, name: String)] {
    let all = items.map { item -> (dose: String, name: String) in
      let parts = item.components(separatedBy: " · ")
      return parts.count > 1 ? (parts[parts.count - 1], parts.dropLast().joined(separator: " · ")) : ("", item)
    }
    return all.count <= 3 ? all : Array(all.prefix(2)) + [("+\(all.count - 2)", "more")]
  }
  var body: some View {
    HStack(spacing: 6) {
      ForEach(Array(tiles.enumerated()), id: \.offset) { i, tile in
        let place = Place.of(i, tiles.count)
        VStack(spacing: 0) {
          if !tile.dose.isEmpty { Text(tile.dose).font(Yond.letters(18)).foregroundStyle(.white) }
          Text(tile.name).font(.system(size: tile.dose.isEmpty ? 14 : 11, weight: .semibold)).foregroundStyle(.white.opacity(0.65))
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .padding(.horizontal, 8)
        .frame(maxWidth: .infinity, minHeight: 40)
        .background(Cut(corner: 9, place: place).fill(Yond.steel))
        .overlay(Cut(corner: 9, place: place).stroke(Yond.edge, lineWidth: 1))
        .accessibilityElement(children: .combine)
      }
    }
  }
}

struct IntakeLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: IntakeActivityAttributes.self) { context in
      VStack(spacing: 8) {
        HStack(spacing: 10) {
          Dose(size: 42)
          Due(state: context.state, stale: context.isStale, size: 32)
          Spacer(minLength: 6)
          Text(context.attributes.title).font(Yond.letters(17)).foregroundStyle(.white).lineLimit(1)
        }
        .frame(height: 42)
        Doses(items: context.state.items)
        Answers(slot: context.state.slot)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 10)
      .dynamicTypeSize(...DynamicTypeSize.large)
      .background(Ground(light: Yond.red))
      .activityBackgroundTint(Color(hex: "#07080A"))
      .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Dose().padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Due(state: context.state, stale: context.isStale, size: 28).frame(height: Dose.large)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 8) {
            Doses(items: context.state.items)
            Answers(slot: context.state.slot)
          }
          .padding(.horizontal, 4)
          .dynamicTypeSize(...DynamicTypeSize.large)
        }
      } compactLeading: {
        Dose(size: Dose.small)
      } compactTrailing: {
        Due(state: context.state, stale: context.isStale, size: 14).frame(maxWidth: 58)
      } minimal: {
        Dose(size: Dose.small)
      }
      .keylineTint(Yond.red)
    }
  }
}
