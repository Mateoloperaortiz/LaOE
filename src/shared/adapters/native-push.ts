import { type ClientHttp2Session, connect } from "node:http2";
import { getEnv } from "@/env";
import { type GoogleTransport, googleToken, guardedInit } from "./google-auth";
import { signJwt } from "./jwt";
import type { PushOutcome, PushPayload } from "./pusher";

export type NativePlatform = "ios" | "android";

const APNS_TIMEOUT_MS = 10_000;
let appleAuth: { token: string; until: number } | undefined;
let appleSession: ClientHttp2Session | undefined;

export function nativePushConfigured(): Record<NativePlatform, boolean> {
  const env = getEnv();
  return {
    ios: Boolean(
      env.APNS_BUNDLE_ID &&
        env.APNS_TEAM_ID &&
        env.APNS_KEY_ID &&
        env.APNS_KEY_BASE64 &&
        env.APNS_ENVIRONMENT,
    ),
    android: Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_KEY_BASE64),
  };
}

function apnsToken() {
  if (appleAuth && appleAuth.until > Date.now()) return appleAuth.token;
  const env = getEnv();
  if (!env.APNS_KEY_BASE64 || !env.APNS_KEY_ID || !env.APNS_TEAM_ID)
    throw new Error("APNs sin configurar");
  const token = signJwt(
    "ES256",
    env.APNS_KEY_BASE64,
    { iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) },
    env.APNS_KEY_ID,
  );
  appleAuth = { token, until: Date.now() + 45 * 60_000 };
  return token;
}

const sendToFcm: GoogleTransport = (url, init) => fetch(url, guardedInit(init));

const fcmToken = googleToken({
  scope: "https://www.googleapis.com/auth/firebase.messaging",
  signClaims: (claims) => {
    const { FCM_KEY_BASE64: key, FCM_CLIENT_EMAIL: iss } = getEnv();
    if (!key || !iss) throw new Error("FCM sin configurar");
    return signJwt("RS256", key, { iss, ...claims });
  },
  send: sendToFcm,
  rejection: () => new Error("FCM no entregó el token"),
});

function outcome(provider: string, statusCode: number, reason: string): PushOutcome {
  if (statusCode >= 200 && statusCode < 300) return { ok: true, statusCode };
  // Un fallo de credenciales o de formato general no prueba que el token dejó de existir.
  const gone =
    provider === "APNs"
      ? reason === "Unregistered" || reason === "BadDeviceToken"
      : reason === "UNREGISTERED";
  return { ok: false, gone, statusCode, error: `${provider} rechazó el envío` };
}

async function sendToApple(
  token: string,
  body: object,
  pushType: "alert" | "liveactivity",
): Promise<PushOutcome> {
  const env = getEnv();
  const auth = apnsToken();
  const live = pushType === "liveactivity";
  const origin =
    env.APNS_ENVIRONMENT === "production"
      ? "https://api.push.apple.com"
      : "https://api.sandbox.push.apple.com";
  if (!appleSession || appleSession.closed || appleSession.destroyed) {
    const session = connect(origin);
    session.unref();
    session.on("error", () => session.destroy());
    session.once("goaway", () => {
      session.close();
    });
    session.once("close", () => {
      if (appleSession === session) appleSession = undefined;
    });
    appleSession = session;
  }
  const session = appleSession;
  return new Promise((resolve, reject) => {
    const stream = session.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      "apns-topic": live ? `${env.APNS_BUNDLE_ID}.push-type.liveactivity` : env.APNS_BUNDLE_ID,
      "apns-push-type": pushType,
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + (live ? 300 : 3600)),
      authorization: `bearer ${auth}`,
    });
    const timer = setTimeout(
      () => stream.destroy(new Error("Tiempo de espera APNs")),
      APNS_TIMEOUT_MS,
    );
    stream.once("close", () => {
      clearTimeout(timer);
      reject(new Error("APNs cerró la conexión antes de completar la respuesta"));
    });
    let status = 0;
    let reply = "";
    stream.once("response", (headers) => {
      status = Number(headers[":status"]);
    });
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      if (reply.length < 4096) reply += chunk;
    });
    stream.once("error", reject);
    stream.once("end", () => {
      if (!status) {
        reject(new Error("Sin respuesta APNs"));
        return;
      }
      let reason = "";
      try {
        reason = JSON.parse(reply).reason ?? "";
      } catch {}
      if (reason === "ExpiredProviderToken") appleAuth = undefined;
      resolve(outcome("APNs", status, reason));
    });
    stream.end(JSON.stringify(body));
  });
}

async function sendToGoogle(message: object): Promise<PushOutcome> {
  const auth = await fcmToken.get();
  const reply = await sendToFcm(
    `https://fcm.googleapis.com/v1/projects/${getEnv().FCM_PROJECT_ID}/messages:send`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    },
  );
  if (reply.status === 401) fcmToken.forget();
  if (reply.ok) {
    await reply.body?.cancel();
    return outcome("FCM", reply.status, "");
  }
  const data = await reply.json().catch(() => null);
  const details: unknown = data?.error?.details;
  const reason = Array.isArray(details)
    ? details.find((d) => d?.["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError")
        ?.errorCode
    : "";
  return outcome("FCM", reply.status, reason);
}

export async function sendNativePush(
  platform: NativePlatform,
  token: string,
  payload: PushPayload,
): Promise<PushOutcome> {
  if (!nativePushConfigured()[platform])
    return { ok: false, gone: false, statusCode: 503, error: "Transporte push sin configurar" };
  try {
    return platform === "ios"
      ? await sendToApple(
          token,
          {
            aps: { alert: { title: payload.title, body: payload.body }, sound: "default" },
            body: { path: payload.url },
          },
          "alert",
        )
      : await sendToGoogle({
          token,
          notification: { title: payload.title, body: payload.body },
          data: { path: payload.url },
          android: { ttl: "3600s", notification: { channel_id: "mi-oe" } },
        });
  } catch {
    return {
      ok: false,
      gone: false,
      statusCode: null,
      error: "Sin respuesta del servicio de push",
    };
  }
}

/** Un marcador entrega un snapshot completo; un mensaje posterior puede sustituir al pendiente. */
export function sendSportPush(
  device: {
    kind: "ios-start" | "ios-update" | "android";
    token: string;
    registrationKey: string | null;
  },
  matchId: string,
  state: { title: string; score: string; detail: string; version: number },
  status: "live" | "final" | "ended",
  timestamp: number,
): Promise<PushOutcome> {
  if (device.kind === "android")
    return sendToGoogle({
      token: device.token,
      data: { kind: "oe-sport", matchId, ...state, version: String(state.version), status },
      android: { priority: "HIGH", ttl: "300s", collapse_key: matchId },
    });
  const start = device.kind === "ios-start";
  const ongoingEvent = start ? "start" : "update";
  const end = status !== "live";
  return sendToApple(
    device.token,
    {
      aps: {
        timestamp,
        event: end ? "end" : ongoingEvent,
        "content-state": state,
        ...(end
          ? { "dismissal-date": timestamp + (status === "final" ? 300 : 0) }
          : { "stale-date": timestamp + 60 * 30 }),
        ...(start
          ? {
              "attributes-type": "OESportAttributes",
              attributes: { matchId, registrationKey: device.registrationKey },
              alert: { title: state.title, body: state.detail },
              "input-push-token": 1,
            }
          : {}),
      },
    },
    "liveactivity",
  );
}
