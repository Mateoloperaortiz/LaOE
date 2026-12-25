module.exports = {
  type: "widget",
  name: "DeportesOE",
  bundleIdentifier: ".deportes",
  deploymentTarget: "16.4",
  frameworks: ["WidgetKit", "SwiftUI", "ActivityKit"],
  entitlements: { "com.apple.security.application-groups": ["group.com.oeeafit.mioe.sports"] },
};
