import ActivityKit
import ExpoModulesCore
import WidgetKit

private typealias MatchActivity = Activity<OESportAttributes>

/// Un push que inicia la actividad despierta la app por un momento. Aquí se registra su token de
/// actualización, aunque no estén el árbol de React ni la sesión guardada en el Keychain.
@MainActor private final class SportsActivities: NSObject, URLSessionTaskDelegate {
  static let shared = SportsActivities()
  private var tokenTasks: [String: Task<Void, Never>] = [:]
  private var observer: Task<Void, Never>?
  private let defaults = UserDefaults.standard
  private var client: URLSession {
    let config = URLSessionConfiguration.ephemeral
    config.timeoutIntervalForRequest = 8
    config.httpShouldSetCookies = false
    return URLSession(configuration: config, delegate: self, delegateQueue: nil)
  }
  nonisolated func urlSession(_ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }

  func observe() {
    guard observer == nil else { return }
    for activity in MatchActivity.activities { attach(activity) }
    observer = Task {
      for await activity in MatchActivity.activityUpdates { attach(activity) }
    }
  }
  private func attach(_ activity: MatchActivity) {
    guard tokenTasks[activity.id] == nil else { return }
    tokenTasks[activity.id] = Task {
      defer { tokenTasks[activity.id] = nil }
      func send(_ data: Data) async {
        if let key = activity.attributes.registrationKey { await register(data, activity.attributes.matchId, key) }
        NotificationCenter.default.post(name: .oeMatchToken, object: nil,
          userInfo: ["matchId": activity.attributes.matchId, "token": data.hex])
      }
      if let data = activity.pushToken { await send(data) }
      for await data in activity.pushTokenUpdates { await send(data) }
    }
  }
  private func register(_ data: Data, _ id: String, _ key: String) async {
    guard let base = Bundle.main.object(forInfoDictionaryKey: "OESportsOrigin") as? String,
      let url = URL(string: base + "/api/mobile/sports/device")
    else { return }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try? JSONSerialization.data(withJSONObject: [
      "matchId": id, "kind": "ios-update", "registrationKey": key, "token": data.hex])
    let session = client
    defer { session.finishTasksAndInvalidate() }
    for attempt in 0..<3 {
      if let (_, response) = try? await session.data(for: req),
        let http = response as? HTTPURLResponse, (200..<500).contains(http.statusCode) { return }
      try? await Task.sleep(nanoseconds: UInt64(attempt + 1) * 500_000_000)
    }
  }
  func reconcile(_ encoded: String) async throws -> [[String: String]] {
    struct Row: Decodable {
      let id: String
      let status: String
      let state: OESportAttributes.ContentState?
    }
    let rows = try JSONDecoder().decode([Row].self, from: Data(encoded.utf8))
    let byID = Dictionary(rows.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    var presented = Set(defaults.stringArray(forKey: "oe.sports.presented") ?? [])
    presented.formIntersection(byID.keys)
    var active: [String: MatchActivity] = [:]
    for activity in MatchActivity.activities {
      let id = activity.attributes.matchId
      guard let row = byID[id], row.status == "live", active[id] == nil else {
        let row = byID[id]
        let final = row?.status == "final" ? row?.state : nil
        let content = final.map { ActivityContent(state: $0, staleDate: nil) }
        await activity.end(content, dismissalPolicy: final == nil ? .immediate : .default)
        continue
      }
      attach(activity)
      presented.insert(id)
      active[id] = activity
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return [] }
    for row in rows where row.status == "live" {
      guard let state = row.state else { continue }
      let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(60 * 60))
      if let existing = active[row.id] {
        if state.version > existing.content.state.version { await existing.update(content) }
      } else if !presented.contains(row.id) {
        // Una actividad que la persona descartó no vuelve a salir en ese partido.
        let attrs = OESportAttributes(matchId: row.id, registrationKey: nil)
        let activity = (try? MatchActivity.request(attributes: attrs, content: content, pushType: .token))
          ?? (try? MatchActivity.request(attributes: attrs, content: content))
        if let activity {
          attach(activity)
          presented.insert(row.id)
          active[row.id] = activity
        }
      }
    }
    defaults.set(Array(presented), forKey: "oe.sports.presented")
    return active.compactMap { id, activity in
      activity.pushToken.map { ["matchId": id, "token": $0.hex] }
    }
  }
}
private extension Data {
  var hex: String { map { String(format: "%02x", $0) }.joined() }
}
public final class SportsAppDelegate: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() { SportsActivities.shared.observe() }
}
private extension Notification.Name { static let oeMatchToken = Notification.Name("oeMatchToken") }
public final class OESportsModule: Module {
  private var listener: NSObjectProtocol?
  private var startTokens: Task<Void, Never>?
  public func definition() -> ModuleDefinition {
    Name("OESports")
    Events("onActivityToken", "onStartToken")
    OnStartObserving {
      if #available(iOS 17.2, *) {
        self.startTokens = Task { [weak self] in
          for await bytes in MatchActivity.pushToStartTokenUpdates {
            self?.sendEvent("onStartToken", ["token": bytes.hex])
          }
        }
      }
      self.listener = NotificationCenter.default.addObserver(forName: .oeMatchToken, object: nil, queue: .main) {
        [weak self] note in
        if let data = note.userInfo as? [String: String] { self?.sendEvent("onActivityToken", data) }
      }
    }
    OnStopObserving {
      self.startTokens?.cancel()
      self.startTokens = nil
      if let listener = self.listener { NotificationCenter.default.removeObserver(listener) }
      self.listener = nil
    }
    AsyncFunction("setWidgetAccess") { (endpoint: String, token: String) in
      let access = !token.isEmpty ? URL(string: endpoint).map { SportsStore.Access(endpoint: $0, token: token) } : nil
      if SportsStore.access() != access {
        try SportsStore.setAccess(access)
        WidgetCenter.shared.reloadTimelines(ofKind: SportsStore.widgetKind)
      }
    }
    AsyncFunction("setFixtures") { (encoded: String) in
      let bytes = Data(encoded.utf8)
      let defaults = SportsStore.defaults
      if defaults?.data(forKey: SportsStore.fixturesKey) != bytes {
        defaults?.set(bytes, forKey: SportsStore.fixturesKey)
        WidgetCenter.shared.reloadTimelines(ofKind: SportsStore.widgetKind)
      }
    }
    AsyncFunction("startToken") { () -> String? in
      if #available(iOS 17.2, *), ActivityAuthorizationInfo().areActivitiesEnabled {
        return MatchActivity.pushToStartToken?.hex
      }
      return nil
    }
    AsyncFunction("reconcile") { (encoded: String) async throws -> [[String: String]] in
      try await SportsActivities.shared.reconcile(encoded)
    }
  }
}
