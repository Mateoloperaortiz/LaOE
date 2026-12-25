// El binario y las declaraciones de asociación HTTPS deben apuntar a la misma casa.
const origin = new URL(process.env.EXPO_PUBLIC_CASA_ORIGIN ?? "https://oeeafit.com");
const verified = origin.protocol === "https:";
module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    infoPlist: {
      ...config.ios.infoPlist,
      NSSupportsLiveActivities: true,
      OESportsOrigin: origin.origin,
    },
    entitlements: {
      ...config.ios.entitlements,
      "com.apple.security.application-groups": ["group.com.oeeafit.mioe.sports"],
    },
    ...(process.env.OE_APPLE_TEAM_ID ? { appleTeamId: process.env.OE_APPLE_TEAM_ID } : {}),
    ...(verified ? { associatedDomains: ["applinks:" + origin.host] } : {}),
  },
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    ...(verified
      ? {
          intentFilters: [
            {
              action: "VIEW",
              autoVerify: true,
              category: ["BROWSABLE", "DEFAULT"],
              data: [
                { path: "/app" },
                { pathPrefix: "/app/" },
                { pathPrefix: "/activar/" },
                { pathPrefix: "/a/" },
              ].map((path) => ({
                scheme: "https",
                host: origin.hostname,
                ...(origin.port ? { port: origin.port } : {}),
                ...path,
              })),
            },
          ],
        }
      : {}),
  },
  plugins: [
    ...config.plugins,
    "@bacons/apple-targets",
    [
      "expo-notifications",
      {
        defaultChannel: "mi-oe",
        color: "#001f3e",
        mode: process.env.OE_APNS_ENVIRONMENT === "production" ? "production" : "development",
      },
    ],
  ],
});
