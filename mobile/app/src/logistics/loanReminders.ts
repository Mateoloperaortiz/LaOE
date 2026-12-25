import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { ApiError, origin, request } from "../api";
import { t } from "../copy";
import { changeQueue } from "./hostQueue";
import { type ReturnLoan, reminderTime, returnSchedule } from "./returnSchedule";

const store = "oe.return-reminders.v1";
const channel = "oe-returns";
const prefix = (personId: string) => `oe.return:${origin}:${personId}:`;
const listeners = new Set<() => void>();
let selection: string[] | null = null;
let activeOwner: string | null | undefined;
let refreshSelection: (() => void) | undefined;

/** Una lectura nueva del inventario puede traer un préstamo que se acaba de cerrar. */
export function refreshLoanReminders() {
  if (selection?.length) refreshSelection?.();
}
const atomic = <T>(run: () => Promise<T>) => changeQueue(store, run);
function notify(ids: string[]) {
  selection = ids;
  for (const fn of listeners) fn();
}
async function read() {
  if (selection === null) {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(store)) ?? "[]");
    if (
      !Array.isArray(value) ||
      !value.every((id: unknown) => typeof id === "string" && id.startsWith("oe.return:"))
    )
      throw new Error(t("T-5275"));
    notify(value);
    return value as string[];
  }
  return selection;
}
async function save(ids: string[]) {
  if (ids.length) await AsyncStorage.setItem(store, JSON.stringify(ids));
  else await AsyncStorage.removeItem(store);
  notify(ids);
}
export function useLoanReminderEnabled(personId: string, id: string) {
  return useSyncExternalStore(subscribe, () => selection?.includes(prefix(personId) + id) ?? null);
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
async function cancel(identifier: string) {
  const n = await import("expo-notifications");
  await n.cancelScheduledNotificationAsync(identifier);
  await n.dismissNotificationAsync(identifier);
}
async function schedule(identifier: string, endsAt: string) {
  const n = await import("expo-notifications");
  await n.scheduleNotificationAsync({
    identifier,
    content: {
      title: t("T-5272"),
      body: t("T-5273"),
      sound: "default",
      data: { path: "/app/inventario?devoluciones=1", endsAt },
    },
    trigger: {
      type: n.SchedulableTriggerInputTypes.DATE,
      date: new Date(reminderTime(endsAt)),
      channelId: channel,
    },
  });
}
async function askPermission() {
  const n = await import("expo-notifications");
  if (Platform.OS === "android") {
    await n.setNotificationChannelAsync(channel, {
      name: t("T-5272"),
      importance: n.AndroidImportance.DEFAULT,
    });
    if ((await n.getNotificationChannelAsync(channel))?.importance === n.AndroidImportance.NONE)
      throw new Error(t("T-5274"));
  }
  let p = await n.getPermissionsAsync();
  if (!p.granted && p.canAskAgain) p = await n.requestPermissionsAsync();
  if (!p.granted && p.ios?.status !== n.IosAuthorizationStatus.PROVISIONAL)
    throw new Error(t("T-5274"));
}
export async function setLoanReminder(personId: string, loan: ReturnLoan, enabled: boolean) {
  // El diálogo del sistema puede quedar abierto mientras cambia la sesión.
  if (enabled) await askPermission();
  await atomic(async () => {
    if (activeOwner !== personId) throw new Error(t("T-5275"));
    const current = await read();
    const key = prefix(personId) + loan.id;
    if (enabled) {
      if (!(reminderTime(loan.endsAt) > Date.now())) throw new Error(t("T-5276"));
      if (current.includes(key)) return;
      // Persistir la intención primero permite recuperar una interrupción entre el guardado y el aviso del SO.
      await save([...current, key]);
      try {
        await schedule(key, loan.endsAt);
      } catch (error) {
        await cancel(key);
        await save(current);
        throw error;
      }
    } else {
      await cancel(key);
      await save(current.filter((id) => id !== key));
    }
  });
}
/** Cancela los avisos de otras cuentas y devuelve los de esta. */
async function keepOwn(personId: string | null) {
  const ids = await read();
  const mine = personId ? ids.filter((id) => id.startsWith(prefix(personId))) : [];
  const others = ids.filter((id) => !mine.includes(id));
  if (others.length) {
    for (const id of others) await cancel(id);
    await save(mine);
  }
  return mine;
}
async function outstandingLoans(personId: string, signal: AbortSignal) {
  try {
    const data = await request<{ personId: string; loans: ReturnLoan[] }>(
      "/api/mobile/inventory/returns",
      { signal },
    );
    return data.personId === personId ? data.loans : null;
  } catch (error) {
    // Una pérdida de acceso confirmada retira los avisos; un fallo de red conserva la última fecha.
    if (error instanceof ApiError && [403, 428].includes(error.status)) return [];
    throw error;
  }
}
async function reconcile(scope: string, selected: string[], loans: ReturnLoan[]) {
  const current = await read();
  // Un cambio que el usuario hizo mientras viajaba la consulta tiene prioridad.
  const checked = current.filter((id) => selected.includes(id)).map((id) => id.slice(scope.length));
  if (!checked.length) return;
  const n = await import("expo-notifications");
  const pending = (await n.getAllScheduledNotificationsAsync()).filter((r) =>
    r.identifier.startsWith(scope),
  );
  const plan = returnSchedule(
    checked,
    loans,
    new Map(pending.map((r) => [r.identifier.slice(scope.length), r.content.data?.endsAt])),
    Date.now(),
  );
  for (const id of plan.cancel) await cancel(scope + id);
  for (const loan of plan.schedule) await schedule(scope + loan.id, loan.endsAt);
  const closed = checked.filter((id) => !plan.keep.includes(id)).map((id) => scope + id);
  if (closed.length) await save(current.filter((id) => !closed.includes(id)));
}
async function synchronize(personId: string | null, signal: AbortSignal) {
  const current = () => activeOwner === personId && !signal.aborted;
  const selected = await atomic(async () => (current() ? keepOwn(personId) : []));
  if (!personId || !selected.length || signal.aborted) return;
  const loans = await outstandingLoans(personId, signal);
  if (!loans || signal.aborted) return;
  await atomic(async () => {
    if (current()) await reconcile(prefix(personId), selected, loans);
  });
}
/** undefined conserva los avisos al abrir sin red; null corresponde a una sesión cerrada o sin acceso. */
export function useLoanReminderSession(personId: string | null | undefined) {
  useEffect(() => {
    activeOwner = personId;
    if (personId === undefined) return;
    const controller = new AbortController();
    let syncing = false;
    let again = false;
    const refresh = () => {
      if (syncing) {
        again = true;
        return;
      }
      again = false;
      syncing = true;
      void synchronize(personId, controller.signal)
        .catch(() => {
          // La última fecha confirmada sigue programada al perder la red. Se reintenta en primer plano.
        })
        .finally(() => {
          syncing = false;
          if (again && !controller.signal.aborted) refresh();
        });
    };
    refreshSelection = refresh;
    refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === "active" && selection?.length) refresh();
    }, 60_000);
    return () => {
      controller.abort();
      refreshSelection = undefined;
      listener.remove();
      clearInterval(interval);
    };
  }, [personId]);
}
