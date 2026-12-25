import ActivityKit
import SwiftUI
import WidgetKit

private struct MatchEntry: TimelineEntry {
  let date: Date
  let fixture: SportFixture?
}

private final class SameOriginWidgetRequest: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

private struct Schedule: TimelineProvider {
  func placeholder(in context: Context) -> MatchEntry { .init(date: .now, fixture: nil) }
  func getSnapshot(in context: Context, completion: @escaping (MatchEntry) -> Void) {
    completion(entries().first ?? placeholder(in: context))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<MatchEntry>) -> Void) {
    Task {
      if let access = SportsStore.access() { await refresh(access) }
      completion(Timeline(entries: entries(), policy: .after(Date().addingTimeInterval(30 * 60))))
    }
  }
  private func refresh(_ access: SportsStore.Access) async {
    struct Feed: Decodable { let fixtures: [SportFixture] }
    var req = URLRequest(url: access.endpoint)
    req.setValue("Bearer " + access.token, forHTTPHeaderField: "Authorization")
    let config = URLSessionConfiguration.ephemeral
    config.timeoutIntervalForRequest = 8
    config.httpShouldSetCookies = false
    let session = URLSession(configuration: config, delegate: SameOriginWidgetRequest(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    guard let (data, response) = try? await session.data(for: req),
      let http = response as? HTTPURLResponse, SportsStore.access() == access else { return }
    let defaults = SportsStore.defaults
    if http.statusCode == 401 || http.statusCode == 403 {
      try? SportsStore.setAccess(nil)
      defaults?.removeObject(forKey: SportsStore.fixturesKey)
    } else if http.statusCode == 200, let feed = try? JSONDecoder().decode(Feed.self, from: data),
      let bytes = try? JSONEncoder().encode(feed.fixtures) {
      defaults?.set(bytes, forKey: SportsStore.fixturesKey)
    }
  }
  /// The next fixture advances even when Mi OE has been suspended for days.
  private func entries() -> [MatchEntry] {
    let now = Date()
    let data = SportsStore.defaults?.data(forKey: SportsStore.fixturesKey) ?? Data()
    let schedule = ((try? JSONDecoder().decode([SportFixture].self, from: data)) ?? [])
      .filter { $0.startsAt > now.timeIntervalSince1970 }
      .sorted { $0.startsAt < $1.startsAt }
    var result = [MatchEntry(date: now, fixture: schedule.first)]
    for (index, fixture) in schedule.enumerated() {
      let next = schedule.dropFirst(index + 1).first
      result.append(.init(date: Date(timeIntervalSince1970: fixture.startsAt), fixture: next))
    }
    return result
  }
}

private let navy = Color(red: 0, green: 0.12, blue: 0.24)
private struct MatchWidgetView: View {
  let entry: MatchEntry
  private static let fixtureTime: DateFormatter = {
    let date = DateFormatter()
    date.locale = Locale(identifier: "es_CO")
    date.timeZone = TimeZone(identifier: "America/Bogota")
    date.dateFormat = "d MMM · HH:mm"
    return date
  }()
  @ViewBuilder var card: some View {
    VStack(alignment: .leading, spacing: 5) {
      Label("T-5260", systemImage: "calendar").font(.caption.weight(.semibold))
      if let fixture = entry.fixture {
        Text(verbatim: fixture.title).font(.headline).lineLimit(2)
        Text(verbatim: Self.fixtureTime.string(from: Date(timeIntervalSince1970: fixture.startsAt)))
          .font(.subheadline).lineLimit(2).fixedSize(horizontal: false, vertical: true)
        if !fixture.detail.isEmpty { Text(verbatim: fixture.detail).font(.caption).lineLimit(2) }
      } else {
        Text("T-5262").font(.headline)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .foregroundColor(.white)
    .widgetURL(SportsStore.deepLink(entry.fixture?.id))
  }
  var body: some View {
    if #available(iOSApplicationExtension 17.0, *) { card.containerBackground(navy, for: .widget) }
    else { card.padding().background(navy) }
  }
}

private struct NextMatch: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: SportsStore.widgetKind, provider: Schedule()) { MatchWidgetView(entry: $0) }
      .configurationDisplayName("T-5260")
      .description("T-5261")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}

private struct LiveMatch: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: OESportAttributes.self) { context in
      VStack(alignment: .leading, spacing: 3) {
        Text(context.state.title).font(.headline)
        Text(context.state.score).font(.title.bold().monospacedDigit())
        Text(context.state.detail).font(.subheadline)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding().foregroundColor(.white).activityBackgroundTint(navy)
      .widgetURL(SportsStore.deepLink(context.attributes.matchId))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Text(context.state.title).font(.headline) }
        DynamicIslandExpandedRegion(.trailing) { Text(context.state.score).bold().monospacedDigit() }
        DynamicIslandExpandedRegion(.bottom) { Text(context.state.detail) }
      } compactLeading: { Image(systemName: "sportscourt.fill") }
        compactTrailing: { Text(context.state.score).monospacedDigit() }
        minimal: { Image(systemName: "sportscourt.fill") }
        .widgetURL(SportsStore.deepLink(context.attributes.matchId))
    }
  }
}

@main struct SportsWidgets: WidgetBundle {
  var body: some Widget { NextMatch(); LiveMatch() }
}
