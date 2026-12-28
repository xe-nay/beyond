import ActivityKit
import ExpoModulesCore
import os

// Starts, updates and ends the one live session activity. Dates arrive as milliseconds since 1970.
// Every step is logged under the "BeyondLive" category, so the device log shows what iOS said.
private let beyondLog = os.Logger(subsystem: "app.beyond.fitness", category: "BeyondLive")

public class LiveActivityModule: Module {
  private var answerObserver: NSObjectProtocol?
  private var restObserver: NSObjectProtocol?
  static let workoutRelevance: Double = 100
  static let intakeRelevance: Double = 10
  /// The intake reminder appears this long before its time.
  static let intakeLead: TimeInterval = 15 * 60

  public func definition() -> ModuleDefinition {
    Name("LiveActivity")

    // Taken or Skip pressed on the intake reminder (IntakeAnswerIntent, run inside the app).
    // −15 s, +15 s or Skip pressed on the rest countdown (RestIntent, run inside the app).
    Events("onIntakeAnswer", "onRestPress")
    OnStartObserving {
      self.answerObserver = NotificationCenter.default.addObserver(forName: Notification.Name("BeyondIntakeAnswer"), object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onIntakeAnswer", [:])
      }
      self.restObserver = NotificationCenter.default.addObserver(forName: Notification.Name("BeyondRestPress"), object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onRestPress", [:])
      }
    }
    OnStopObserving {
      if let o = self.answerObserver { NotificationCenter.default.removeObserver(o) }
      if let o = self.restObserver { NotificationCenter.default.removeObserver(o) }
      self.answerObserver = nil
      self.restObserver = nil
    }

    /// Rest presses since the app last asked ("plus|<rest end ms>|<pressed at ms>"), oldest first, cleared.
    /// Each press is its own key (RestIntent), so taking them never loses one written meanwhile.
    Function("takeRestPresses") { () -> [String] in
      let defaults = UserDefaults.standard
      let keys = defaults.dictionaryRepresentation().keys.filter { $0.hasPrefix("beyond.restPress.") }.sorted()
      var presses: [String] = []
      for key in keys {
        if let p = defaults.string(forKey: key) { presses.append(p) }
        defaults.removeObject(forKey: key)
      }
      return presses
    }

    /// Answers given on the intake reminder since the app last asked ("2026-10-27|08:00|taken"), cleared.
    Function("takeIntakeAnswers") { () -> [String] in
      let key = "beyond.intakeAnswers"
      let pending = UserDefaults.standard.stringArray(forKey: key) ?? []
      UserDefaults.standard.removeObject(forKey: key)
      return pending
    }

    /// Shows the doses due at one time, until answered. Replaces any intake reminder already up.
    AsyncFunction("startIntake") { (title: String, items: [String], dueAt: Double, slot: String) -> String? in
      guard #available(iOS 16.2, *) else { return nil }
      for activity in Activity<IntakeActivityAttributes>.activities where activity.content.state.slot != slot {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      let due = Date(timeIntervalSince1970: dueAt / 1000)
      let state = IntakeActivityAttributes.ContentState(items: items, dueAt: due, slot: slot)
      // Stale at the due time: the reminder turns to "Due now" by itself.
      // Lower than the workout's: with both running, the Dynamic Island shows the workout (Apple: the
      // highest relevance score gets the island; on a tie, the one started first).
      let content = ActivityContent(state: state, staleDate: due, relevanceScore: Self.intakeRelevance)
      if let running = Activity<IntakeActivityAttributes>.activities.first(where: { $0.content.state.slot == slot }) {
        await running.update(content)
        return running.id
      }
      do {
        let id = try await MainActor.run {
          try Activity.request(attributes: IntakeActivityAttributes(title: title), content: content, pushType: nil).id
        }
        beyondLog.notice("intake: started \(slot, privacy: .public)")
        return id
      } catch {
        beyondLog.error("intake failed: \(String(describing: error), privacy: .public)")
        throw error
      }
    }

    /// Sets the intake reminders to exactly these times: one Live Activity per time, starting 15 minutes
    /// before it. A time already showing is updated; a later one is scheduled (iOS 26: the system starts
    /// it at that moment, also with the app closed, and alerts like a notification); one already due starts
    /// now. Any other intake activity, shown or still waiting to start, is ended. Must run with the app in
    /// front (iOS refuses to start or schedule one from the background). Returns the times covered.
    AsyncFunction("planIntakes") { (title: String, plans: [IntakePlan]) -> [String] in
      guard #available(iOS 16.2, *) else { return [] }
      let wanted = Set(plans.map { $0.slot })
      // An update ends every reminder, shown or scheduled (seen on iOS 26). Whatever is still listed from before it is not trusted: all are made anew.
      let updated = !Self.madeHere
      for activity in Activity<IntakeActivityAttributes>.activities {
        let slot = activity.content.state.slot
        beyondLog.notice("intake: found \(slot, privacy: .public) \(String(describing: activity.activityState), privacy: .public) made before an update: \(updated)")
        if updated || !wanted.contains(slot) || !Self.lives(activity) { await activity.end(nil, dismissalPolicy: .immediate) }
      }
      UserDefaults.standard.set(Self.install, forKey: Self.intakeInstallKey)
      var covered: [String] = []
      for plan in plans {
        let due = Date(timeIntervalSince1970: plan.dueAt / 1000)
        let state = IntakeActivityAttributes.ContentState(items: plan.items, dueAt: due, slot: plan.slot)
        // Stale at the due time: the reminder turns to "Due now" by itself.
        let content = ActivityContent(state: state, staleDate: due, relevanceScore: Self.intakeRelevance)
        if let running = Activity<IntakeActivityAttributes>.activities.first(where: { $0.content.state.slot == plan.slot && Self.lives($0) }) {
          if running.content.state != state { await running.update(content) }
          covered.append(plan.slot)
          continue
        }
        let start = due.addingTimeInterval(-Self.intakeLead)
        do {
          if start <= Date() {
            _ = try await MainActor.run { try Activity.request(attributes: IntakeActivityAttributes(title: title), content: content, pushType: nil) }
            beyondLog.notice("intake: started \(plan.slot, privacy: .public)")
          } else if #available(iOS 26.0, *) {
            let alert = AlertConfiguration(
              title: LocalizedStringResource(stringLiteral: title),
              body: LocalizedStringResource(stringLiteral: plan.items.joined(separator: ", ")),
              sound: .default)
            _ = try await MainActor.run {
              try Activity.request(attributes: IntakeActivityAttributes(title: title), content: content, pushType: nil, style: .standard, alertConfiguration: alert, start: start)
            }
            beyondLog.notice("intake: scheduled \(plan.slot, privacy: .public)")
          } else {
            continue
          }
          covered.append(plan.slot)
        } catch {
          beyondLog.error("intake failed for \(plan.slot, privacy: .public): \(String(describing: error), privacy: .public)")
        }
      }
      return covered
    }

    /// The times the intake reminders cover: shown, or scheduled and waiting to start.
    Function("intakeSlots") { () -> [String] in
      guard #available(iOS 16.2, *) else { return [] }
      guard Self.madeHere else { return [] }
      return Activity<IntakeActivityAttributes>.activities.filter { Self.lives($0) }.map { $0.content.state.slot }
    }

    /// Closes the intake reminder (all of them, or the one for a slot).
    AsyncFunction("endIntake") { (slot: String?) in
      guard #available(iOS 16.2, *) else { return }
      for activity in Activity<IntakeActivityAttributes>.activities where slot == nil || activity.content.state.slot == slot {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }

    /// The slot the intake reminder is showing, if any.
    Function("intakeSlot") { () -> String? in
      guard #available(iOS 16.2, *) else { return nil }
      return Activity<IntakeActivityAttributes>.activities.first?.content.state.slot
    }

    // Lets the app write its own steps into the device log next to what iOS reports.
    Function("log") { (message: String) in
      beyondLog.notice("js: \(message, privacy: .public)")
    }

    Function("isAvailable") { () -> Bool in
      if #available(iOS 16.2, *) {
        let enabled = ActivityAuthorizationInfo().areActivitiesEnabled
        beyondLog.notice("isAvailable: enabled=\(enabled)")
        return enabled
      }
      return false
    }

    Function("status") { () -> [String: Any] in
      if #available(iOS 16.2, *) {
        return [
          "supported": true,
          "enabled": ActivityAuthorizationInfo().areActivitiesEnabled,
          "running": Activity<BeyondActivityAttributes>.activities.count,
        ]
      }
      return ["supported": false, "enabled": false, "running": 0]
    }

    AsyncFunction("start") { (name: String, state: [String: Any]) -> String? in
      guard #available(iOS 16.2, *) else { return nil }
      for activity in Activity<BeyondActivityAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      let content = ActivityContent(state: Self.parse(state), staleDate: Self.date(state["staleAt"]), relevanceScore: Self.workoutRelevance)
      // Requested from the main thread, where ActivityKit expects the app to start activities.
      let request: () async throws -> String = { try await MainActor.run { try Activity.request(attributes: BeyondActivityAttributes(name: name), content: content, pushType: nil).id } }
      do {
        let id = try await request()
        beyondLog.notice("start: ok \(id, privacy: .public)")
        return id
      } catch {
        // The app's Live Activity allowance used up (the intake reminders count): the workout matters more.
        // Close the intake ones (their times fall back to notifications) and ask once more.
        beyondLog.error("start failed, retrying without intake reminders: \(String(describing: error), privacy: .public)")
        for activity in Activity<IntakeActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
        do {
          let id = try await request()
          beyondLog.notice("start: ok on retry \(id, privacy: .public)")
          return id
        } catch {
          beyondLog.error("start failed: \(String(describing: error), privacy: .public)")
          throw error
        }
      }
    }

    AsyncFunction("update") { (state: [String: Any]) in
      guard #available(iOS 16.2, *) else { return }
      let content = ActivityContent(state: Self.parse(state), staleDate: Self.date(state["staleAt"]), relevanceScore: Self.workoutRelevance)
      for activity in Activity<BeyondActivityAttributes>.activities {
        await activity.update(content)
      }
      beyondLog.notice("update: \(Activity<BeyondActivityAttributes>.activities.count) activities")
    }

    AsyncFunction("end") { () in
      guard #available(iOS 16.2, *) else { return }
      for activity in Activity<BeyondActivityAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      beyondLog.notice("end")
    }
  }

  static let intakeInstallKey = "beyond.intakeInstall"
  /// This copy of the app: iOS puts each update in a new place.
  static var install: String { Bundle.main.bundleURL.path }
  /// Whether this copy of the app made the intake reminders iOS lists.
  static var madeHere: Bool { UserDefaults.standard.string(forKey: intakeInstallKey) == install }

  /// Shown, or waiting to start. iOS goes on listing one it ended itself (after eight hours) or that was swiped away.
  @available(iOS 16.2, *)
  static func lives(_ activity: Activity<IntakeActivityAttributes>) -> Bool {
    switch activity.activityState {
    case .ended, .dismissed: return false
    default: return true
    }
  }

  private static func date(_ v: Any?) -> Date? {
    guard let ms = v as? Double else { return nil }
    return Date(timeIntervalSince1970: ms / 1000)
  }

  @available(iOS 16.2, *)
  static func parse(_ s: [String: Any]) -> BeyondActivityAttributes.ContentState {
    BeyondActivityAttributes.ContentState(
      mode: s["mode"] as? String ?? "lift",
      title: s["title"] as? String ?? "",
      subtitle: s["subtitle"] as? String ?? "",
      symbol: s["symbol"] as? String ?? "dumbbell.fill",
      accent: s["accent"] as? String ?? "#FF3B2A",
      startedAt: date(s["startedAt"]),
      endsAt: date(s["endsAt"]),
      total: s["total"] as? Double ?? 0,
      detail: s["detail"] as? String,
      setTag: s["setTag"] as? String,
      warm: s["warm"] as? Bool,
      setLoad: s["setLoad"] as? String,
      loadLabel: s["loadLabel"] as? String,
      setReps: s["setReps"] as? String,
      repsLabel: s["repsLabel"] as? String,
      setRir: s["setRir"] as? String
    )
  }
}

/// One intake time for planIntakes: its key ("2026-11-08|07:00"), what to take, and when (ms since 1970).
struct IntakePlan: Record {
  @Field var slot: String = ""
  @Field var items: [String] = []
  @Field var dueAt: Double = 0
}
