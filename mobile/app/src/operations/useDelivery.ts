import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import type { Delivery, DeliveryItem } from "../../../../src/shared/lib/mobile-delivery";
import { ApiError, errorMessage, origin, request } from "../api";
import { everyWhileActive } from "../appState";
import { t } from "../copy";
import { privateStorage } from "../logistics/privateStorage";
import { buildMovement, type Draft, emptyDraft, readDraft, review } from "./delivery";

export type DeliveryTask = ReturnType<typeof useDelivery>;

/** Reintenta cada doce segundos, con la app a la vista, mientras haya un movimiento sin respuesta. */
function useRetryWhile(pending: Draft["pending"] | undefined, send: () => Promise<void>) {
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!pending) return;
    return everyWhileActive(() => void sendRef.current(), 12_000);
  }, [pending]);
}

/**
 * El borrador cifrado de una entrega o devolución. El movimiento se guarda antes de mandarlo, y uno
 * sin respuesta se reintenta con la misma clave. `strict` solo deja mandar lo que `review` aprueba.
 */
export function useDelivery(delivery: Delivery, strict: boolean, refresh: () => void) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [code, setCode] = useState("");
  const [lastRead, setLastRead] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const draftRef = useRef<Draft | null>(null);
  const storageRef = useRef<Awaited<ReturnType<typeof privateStorage>> | null>(null);
  const mounted = useRef(true);
  const lock = useRef(false);
  const onSuccess = useRef(refresh);
  onSuccess.current = refresh;
  const scope = `inventory:${origin}:${delivery.scope}:${delivery.id}:${delivery.status}`;
  useEffect(() => {
    let alive = true;
    mounted.current = true;
    (async () => {
      const storage = await privateStorage(scope);
      const value = await storage.read();
      if (!alive) return;
      const saved = readDraft(value);
      if (value !== null && !saved) throw new Error(t("T-033"));
      storageRef.current = storage;
      draftRef.current = saved ?? emptyDraft(randomUUID());
      setDraft(draftRef.current);
      if (saved) setNotice(t(saved.pending ? "T-5073" : "T-5072"));
    })().catch((e) => {
      if (alive) setError(errorMessage(e));
    });
    return () => {
      alive = false;
      mounted.current = false;
    };
  }, [scope]);
  function replace(next: Draft) {
    draftRef.current = next;
    if (mounted.current) setDraft(next);
  }
  function edit(patch: Partial<Draft>) {
    const old = draftRef.current;
    if (!old || old.pending || lock.current) return;
    const next = { ...old, ...patch };
    replace(next);
    void storageRef.current?.write(next).catch(() => {
      if (mounted.current) setError(t("T-033"));
    });
  }
  function add(raw: string) {
    const value = raw.trim().toUpperCase();
    const currentDraft = draftRef.current;
    if (!currentDraft || currentDraft.pending || lock.current) return false;
    if (!delivery.items.some((i) => i.code === value && i.quantity > 0)) {
      setError(t("T-4371"));
      return false;
    }
    setCode("");
    setError("");
    setLastRead(value);
    if (currentDraft.scans.includes(value)) {
      setNotice(t("T-4372"));
      return true;
    }
    edit({ scans: [value, ...currentDraft.scans] });
    setNotice("");
    return true;
  }
  async function send() {
    const currentDraft = draftRef.current;
    const storage = storageRef.current;
    if (!storage || !currentDraft || !currentDraft.scans.length || lock.current) return;
    if (strict && !currentDraft.pending && !review(currentDraft, delivery).ready) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const pending = currentDraft.pending ?? buildMovement(currentDraft, delivery);
    const frozen = { ...currentDraft, pending };
    let saved = false;
    try {
      await storage.write(frozen);
      saved = true;
      replace(frozen);
      await request("/api/mobile/inventory/movement", { method: "POST", body: pending });
      await storage.write(null);
      if (mounted.current) {
        replace(emptyDraft(randomUUID()));
        setLastRead("");
        setNotice(t("T-4302"));
        onSuccess.current();
      }
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && e.status < 500) {
        const correction = { ...currentDraft, pending: null, requestId: randomUUID() };
        replace(correction);
        await storage.write(correction).catch(() => {});
        setError(e.message);
        setNotice("");
      } else if (saved) {
        setNotice(t("T-5073"));
      } else {
        setError(t("T-033"));
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  useRetryWhile(draft?.pending, send);
  const shown = draft ?? emptyDraft("");
  function remove(item: DeliveryItem) {
    edit({
      scans: shown.scans.filter((v) => v !== item.code),
      damaged: shown.damaged.filter((v) => v !== item.code),
    });
    if (lastRead === item.code) setLastRead("");
    setNotice("");
  }
  return {
    draft: shown,
    plan: review(shown, delivery),
    code,
    setCode,
    lastRead,
    blocked: busy || !draft || !!draft.pending,
    busy,
    notice,
    error,
    add,
    edit,
    remove,
    send,
  };
}
