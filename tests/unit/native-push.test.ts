import { generateKeyPairSync, verify } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ env: {} as Record<string, string>, connect: vi.fn() }));
vi.mock("@/env", () => ({ getEnv: () => state.env }));
vi.mock("node:http2", () => ({ connect: state.connect }));
const payload = { title: "Mi OE", body: "Avisos", url: "/app/avisos" };

afterEach(() => {
  state.env = {};
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("transporte nativo APNs y FCM", () => {
  it("firma ES256, conserva la conexión HTTP/2 y distingue el dispositivo retirado", async () => {
    const signing = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    state.env = {
      APNS_ENVIRONMENT: "sandbox",
      APNS_TEAM_ID: "AAAAAAAAAA",
      APNS_KEY_ID: "BBBBBBBBBB",
      APNS_BUNDLE_ID: "example.mi-oe",
      APNS_KEY_BASE64: Buffer.from(
        signing.privateKey.export({ format: "pem", type: "pkcs8" }),
      ).toString("base64"),
    };
    const conn = new EventEmitter();
    let status = 200;
    let reason = "";
    const messages: string[] = [];
    const send = vi.fn((_headers: Record<string, string>) => {
      const stream = new EventEmitter();
      return Object.assign(stream, {
        setEncoding: vi.fn(),
        end: (data: string) => {
          messages.push(data);
          queueMicrotask(() => {
            stream.emit("response", { ":status": status });
            stream.emit("data", JSON.stringify({ reason }));
            stream.emit("end");
            stream.emit("close");
          });
        },
      });
    });
    state.connect.mockReturnValue(Object.assign(conn, { unref: vi.fn(), request: send }));
    const { sendNativePush, sendSportPush } = await import("@/shared/adapters/native-push");
    const token = "ab".repeat(32);
    expect(await sendNativePush("ios", token, payload)).toEqual({ ok: true, statusCode: 200 });
    expect(state.connect).toHaveBeenCalledWith("https://api.sandbox.push.apple.com");
    const headers = send.mock.calls.at(0)?.[0];
    if (!headers?.authorization) throw new Error("Falta el token APNs");
    expect(headers).toMatchObject({
      ":path": `/3/device/${token}`,
      "apns-topic": "example.mi-oe",
      "apns-push-type": "alert",
    });
    const auth = headers.authorization.slice(7);
    const pieces = auth.split(".");
    expect(
      verify(
        "sha256",
        Buffer.from(pieces.slice(0, 2).join(".")),
        { key: signing.publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(pieces[2] ?? "", "base64url"),
      ),
    ).toBe(true);
    expect(JSON.parse(messages[0] ?? "null")).toMatchObject({
      aps: { alert: { title: "Mi OE" } },
      body: { path: "/app/avisos" },
    });
    const board = { title: "Partido sintético", score: "0–0", detail: "En vivo", version: 2 };
    await sendSportPush(
      { kind: "ios-start", token, registrationKey: "solo-este-partido" },
      "partido",
      board,
      "live",
      1234,
    );
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      "apns-topic": "example.mi-oe.push-type.liveactivity",
      "apns-push-type": "liveactivity",
    });
    expect(JSON.parse(messages.at(-1) ?? "null")).toMatchObject({
      aps: {
        timestamp: 1234,
        event: "start",
        "input-push-token": 1,
        "attributes-type": "OESportAttributes",
        attributes: { matchId: "partido", registrationKey: "solo-este-partido" },
        "content-state": board,
      },
    });
    await sendSportPush(
      { kind: "ios-update", token, registrationKey: null },
      "partido",
      board,
      "final",
      1250,
    );
    expect(JSON.parse(messages.at(-1) ?? "null")).toMatchObject({
      aps: { event: "end", "dismissal-date": 1550 },
    });
    status = 410;
    reason = "Unregistered";
    expect(await sendNativePush("ios", token, payload)).toMatchObject({
      ok: false,
      gone: true,
      statusCode: 410,
    });
    expect(state.connect).toHaveBeenCalledTimes(1);
  });
  it("intercambia la firma por OAuth, reutiliza el acceso y no confunde credenciales de proyecto con un token retirado", async () => {
    const signing = generateKeyPairSync("rsa", { modulusLength: 2048 });
    state.env = {
      FCM_PROJECT_ID: "prueba",
      FCM_CLIENT_EMAIL: "cuenta@example.org",
      FCM_KEY_BASE64: Buffer.from(
        signing.privateKey.export({ type: "pkcs8", format: "pem" }),
      ).toString("base64"),
    };
    let code = "SENDER_ID_MISMATCH";
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      if (url === "https://oauth2.googleapis.com/token") {
        const assertion = (init.body as URLSearchParams).get("assertion");
        expect(assertion).toMatch(/^[^.]+\.[^.]+\.[^.]+$/);
        return Response.json({ access_token: "sintetico", expires_in: 3600 });
      }
      expect(url).toBe("https://fcm.googleapis.com/v1/projects/prueba/messages:send");
      expect(init.headers).toMatchObject({ Authorization: "Bearer sintetico" });
      const wire = JSON.parse(String(init.body));
      if (wire.message.data.kind === "oe-sport") {
        expect(wire.message).toMatchObject({
          token: "dispositivo-sintetico",
          data: { matchId: "partido", status: "live", version: "3" },
          android: { priority: "HIGH", collapse_key: "partido" },
        });
        expect(wire.message.notification).toBeUndefined();
        return Response.json({ name: "projects/sintetico/messages/uno" });
      }
      expect(wire).toMatchObject({
        message: { token: "dispositivo-sintetico", data: { path: "/app/avisos" } },
      });
      return Response.json(
        {
          error: {
            details: [
              { "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: code },
            ],
          },
        },
        { status: code === "UNREGISTERED" ? 404 : 403 },
      );
    });
    vi.stubGlobal("fetch", transport);
    const { sendNativePush, sendSportPush } = await import("@/shared/adapters/native-push");
    expect(await sendNativePush("android", "dispositivo-sintetico", payload)).toMatchObject({
      statusCode: 403,
      gone: false,
    });
    code = "UNREGISTERED";
    expect(await sendNativePush("android", "dispositivo-sintetico", payload)).toMatchObject({
      statusCode: 404,
      gone: true,
    });
    expect(
      await sendSportPush(
        { kind: "android", token: "dispositivo-sintetico", registrationKey: null },
        "partido",
        { title: "Partido sintético", score: "1–0", detail: "En vivo", version: 3 },
        "live",
        1200,
      ),
    ).toMatchObject({ ok: true });
    expect(transport).toHaveBeenCalledTimes(4);
  });
});
