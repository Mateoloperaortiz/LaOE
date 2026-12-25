import ActivityKit
import Foundation

struct OESportAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    let title: String
    let score: String
    let detail: String
    let version: Int
  }
  let matchId: String
  let registrationKey: String?
}

struct SportFixture: Codable {
  let id: String
  let title: String
  let detail: String
  let startsAt: Double
}

enum SportsStore {
  static let group = "group.com.oeeafit.mioe.sports"
  static let widgetKind = "OEUpcomingSport"
  static let fixturesKey = "fixtures"
  static var defaults: UserDefaults? { UserDefaults(suiteName: group) }
  struct Access: Codable, Equatable {
    let endpoint: URL
    let token: String
  }
  private static var file: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("fixture-access.json")
  }
  static func access() -> Access? {
    guard let file, let bytes = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(Access.self, from: bytes)
  }
  static func setAccess(_ value: Access?) throws {
    guard var file else { return }
    guard let value else {
      if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
      return
    }
    let bytes = try JSONEncoder().encode(value)
    try bytes.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var flags = URLResourceValues()
    flags.isExcludedFromBackup = true
    try file.setResourceValues(flags)
  }
  static func deepLink(_ id: String?) -> URL? {
    var link = URLComponents()
    link.scheme = "mioe"
    link.host = "deportes"
    if let id { link.path = "/" + id }
    return link.url
  }
}
