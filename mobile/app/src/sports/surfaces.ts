import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { SportMatch } from "../../../../src/shared/sport-match";
import { sportSurfaceState, sportSurfaceTitle } from "../../../../src/shared/sport-surface";
import { origin, request } from "../api";
import { t } from "../copy";

type Kind = "android" | "ios-start" | "ios-update";
type ActivityToken = { matchId: string; token: string };
type NativeSports = {
  setWidgetAccess(endpoint: string, token: string): Promise<void>;
  setFixtures(fixtures: string): Promise<void>;
  reconcile(rows: string): Promise<ActivityToken[]>;
  channel(): Promise<void>;
  startToken(): Promise<string | null>;
  addListener(event: string, listener: (value: ActivityToken) => void): { remove(): void };
};
const native = requireOptionalNativeModule<NativeSports>("OESports");
const sent = new Map<string, string>();
let follows = new Set<string>();
let sessionEpoch = 0;
let queue = Promise.resolve();
let widgetCredential: Promise<void> | undefined;
let subscriptions: { remove(): void }[] = [];

async function register(matchId: string, kind: Kind, token: string) {
  const key = `${matchId}/${kind}`;
  const epoch = sessionEpoch;
  if (!follows.has(matchId)) return false;
  if (sent.get(key) === token) return true;
  await request("/api/mobile/sports/device", { method: "POST", body: { matchId, kind, token } });
  if (epoch !== sessionEpoch || !follows.has(matchId)) return false;
  sent.set(key, token);
  return true;
}

async function platformToken({ ask }: { ask: boolean }) {
  if (!native) return null;
  if (Platform.OS === "ios") {
    const token = await native.startToken();
    return token ? { kind: "ios-start" as const, token } : null;
  }
  const push = await import("expo-notifications");
  if (ask) await native.channel();
  const permission = await (ask ? push.requestPermissionsAsync() : push.getPermissionsAsync());
  if (!permission.granted) return null;
  const token = (await push.getDevicePushTokenAsync()).data;
  return typeof token === "string" ? { kind: "android" as const, token } : null;
}

/** Solo cuando la persona acaba de seguir el partido: en Android pide el permiso de avisos. */
export async function prepareMatchFollow(matchId: string): Promise<boolean> {
  follows.add(matchId);
  try {
    const target = await platformToken({ ask: true });
    return target
      ? await register(matchId, target.kind, target.token)
      : sent.has(`${matchId}/ios-update`);
  } catch {
    return false;
  }
}

function listenForTokens(sports: NativeSports) {
  subscriptions.push(
    sports.addListener("onActivityToken", ({ matchId, token }) => {
      void register(matchId, "ios-update", token).catch(() => {});
    }),
    sports.addListener("onStartToken", ({ token }) => {
      void Promise.allSettled(Array.from(follows, (id) => register(id, "ios-start", token)));
    }),
  );
}

// Al widget solo le llega una credencial revocable que lee el calendario.
async function grantWidgetAccess(sports: NativeSports, epoch: number) {
  try {
    const { token } = await request<{ token: string }>("/api/mobile/sports/widget", {
      method: "POST",
      body: {},
    });
    if (epoch === sessionEpoch)
      await sports.setWidgetAccess(`${origin}/api/mobile/sports/widget`, token);
  } catch {
    if (epoch === sessionEpoch) widgetCredential = undefined;
  }
}

async function registerFollowed(followed: SportMatch[], tokens: ActivityToken[], epoch: number) {
  const target = await platformToken({ ask: false }).catch(() => null);
  if (epoch !== sessionEpoch) return;
  const ongoing = followed.filter((m) => m.status !== "final");
  await Promise.allSettled([
    ...tokens.map(({ matchId, token }) => register(matchId, "ios-update", token)),
    ...(target ? ongoing.map((m) => register(m.id, target.kind, target.token)) : []),
  ]);
}

function upcomingFixtures(matches: SportMatch[]) {
  return matches
    .filter((m) => m.status === "scheduled" && Date.parse(m.startsAt) > Date.now())
    .map((m) => ({
      id: m.id,
      title: sportSurfaceTitle(m, t),
      detail: [m.sport, m.location].filter(Boolean).join(" · "),
      startsAt: Date.parse(m.startsAt) / 1000,
    }))
    .sort((left, right) => left.startsAt - right.startsAt);
}

export function syncSportsSurfaces(matches: SportMatch[]) {
  const epoch = sessionEpoch;
  const followed = matches.filter((m) => m.following);
  follows = new Set(followed.map((m) => m.id));
  for (const key of sent.keys()) if (!follows.has(key.split("/")[0])) sent.delete(key);
  const fixtures = upcomingFixtures(matches);
  const rows = followed.map((m) => ({
    id: m.id,
    status: m.status,
    state: sportSurfaceState(m, t),
  }));
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (!native || epoch !== sessionEpoch) return;
      if (Platform.OS === "ios" && !subscriptions.length) listenForTokens(native);
      if (!widgetCredential) widgetCredential = grantWidgetAccess(native, epoch);
      await native.setFixtures(JSON.stringify(fixtures));
      const tokens = await native.reconcile(JSON.stringify(rows));
      if (epoch !== sessionEpoch || !followed.length) return;
      // No se espera: una red lenta no puede demorar la cola, que también limpia al cerrar sesión.
      void registerFollowed(followed, tokens, epoch).catch(() => {});
    });
  return queue;
}

export function clearSportsSurfaces() {
  ++sessionEpoch;
  for (const subscription of subscriptions) subscription.remove();
  subscriptions = [];
  widgetCredential = undefined;
  sent.clear();
  follows.clear();
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (!native) return;
      await native.setWidgetAccess("", "");
      await native.setFixtures("[]");
      await native.reconcile("[]");
    });
  return queue;
}
