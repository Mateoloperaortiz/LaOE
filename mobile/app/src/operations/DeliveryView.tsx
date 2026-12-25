import { randomUUID } from "expo-crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, Switch, TextInput, useWindowDimensions, View } from "react-native";
import type { Delivery, DeliveryItem } from "../../../../src/shared/lib/mobile-delivery";
import { ApiError, origin, type Row, request } from "../api";
import { t } from "../copy";
import { privateStorage } from "../logistics/privateStorage";
import { QRReader } from "../Scanner";
import { Button, Card, ErrorText, Label, useColors } from "../theme";
import { type Draft, emptyDraft, movement, readDraft, review } from "./delivery";

export function DeliveryView({
  delivery,
  reservation,
  refresh,
}: {
  delivery: Delivery;
  reservation?: Pick<Row, "title" | "meta" | "detail">;
  refresh: () => void;
}) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const split = width >= 670 && width / fontScale >= 580;
  const readerWidth = Math.round((width - 16) * 0.38);
  const [lastRead, setLastRead] = useState("");
  const c = useColors(),
    returning = delivery.status === "OUT";
  const [draft, setDraft] = useState<Draft | null>(null),
    current = useRef<Draft | null>(null);
  const [code, setCode] = useState(""),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const store = useRef<Awaited<ReturnType<typeof privateStorage>> | null>(null);
  const mounted = useRef(true),
    lock = useRef(false);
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
      store.current = storage;
      current.current = saved ?? emptyDraft(randomUUID());
      setDraft(current.current);
      if (saved) setNotice(t(saved.pending ? "T-5073" : "T-5072"));
    })().catch((e) => {
      if (alive) setError(e instanceof Error ? e.message : t("T-033"));
    });
    return () => {
      alive = false;
      mounted.current = false;
    };
  }, [scope]);
  function replace(next: Draft) {
    current.current = next;
    if (mounted.current) setDraft(next);
  }
  function edit(patch: Partial<Draft>) {
    const old = current.current;
    if (!old || old.pending || lock.current) return;
    const next = { ...old, ...patch };
    replace(next);
    void store.current?.write(next).catch(() => {
      if (mounted.current) setError(t("T-033"));
    });
  }
  function add(raw: string) {
    const value = raw.trim().toUpperCase(),
      d = current.current;
    if (!d || !!d.pending || lock.current) return false;
    if (!delivery.items.some((i) => i.code === value && i.quantity > 0)) {
      setError(t("T-4371"));
      return false;
    }
    setCode("");
    setError("");
    setLastRead(value);
    if (d.scans.includes(value)) {
      setNotice(t("T-4372"));
      return true;
    }
    edit({ scans: [value, ...d.scans] });
    setNotice("");
    return true;
  }
  async function send() {
    const d = current.current,
      storage = store.current;
    if (!storage || !d || !d.scans.length || lock.current) return;
    if (reservation && !d.pending && !review(d, delivery).ready) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const pending = d.pending ?? movement(d, delivery);
    const frozen = { ...d, pending };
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
        const correction = { ...d, pending: null, requestId: randomUUID() };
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
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!draft?.pending) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    function active() {
      clearInterval(interval);
      if (AppState.currentState === "active")
        interval = setInterval(() => void sendRef.current(), 12000);
    }
    active();
    const sub = AppState.addEventListener("change", active);
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [draft?.pending]);
  const byCode = useMemo(
    () => new Map(delivery.items.map((item) => [item.code, item])),
    [delivery.items],
  );
  const blocked = busy || !draft || !!draft.pending;
  const fieldStyle = {
    backgroundColor: c.surface,
    color: c.ink,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    padding: 12,
    fontFamily: "Jakarta",
  };
  const row = draft?.scans.map((v) => byCode.get(v)).filter((item) => !!item) ?? [];
  const plan = review(draft ?? emptyDraft(""), delivery);
  const last = byCode.get(lastRead || row[0]?.code || "");
  const scanner = (
    <>
      <QRReader
        formats={["qr", "code128"]}
        showPhoto={false}
        station={!!reservation}
        disabled={blocked}
        accept={add}
        labels={{
          buttons: [t("T-4366"), t("T-4367")],
          cameraError: t("T-5295"),
          photoError: t("T-5295"),
          noCode: t("T-4371"),
          invalid: t("T-4371"),
        }}
      />
      <Label kind="card">{t("T-4369")}</Label>
      <TextInput
        accessibilityLabel={t("T-4369")}
        style={fieldStyle}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={160}
        editable={!blocked}
        value={code}
        onChangeText={setCode}
        onSubmitEditing={() => add(code)}
      />
      <Button secondary disabled={blocked || !code} label={t("T-4370")} onPress={() => add(code)} />
    </>
  );
  const latest = last && (
    <View
      style={
        reservation
          ? { borderLeftColor: c.orange, borderLeftWidth: 3, paddingLeft: 12, gap: 2 }
          : {}
      }
    >
      <Label kind="label" color={c.muted}>
        {t("T-5071")}
      </Label>
      <Label kind="card">{last.name}</Label>
      <Label kind="secondary" selectable>
        {[reservation && last.code, last.place].filter(Boolean).join(" · ")}
      </Label>
    </View>
  );
  function remove(item: DeliveryItem) {
    edit({
      scans: (draft?.scans ?? []).filter((v) => v !== item.code),
      damaged: (draft?.damaged ?? []).filter((v) => v !== item.code),
    });
    if (lastRead === item.code) setLastRead("");
    setNotice("");
  }
  function material(item: DeliveryItem) {
    const checked = draft?.scans.includes(item.code);
    const state = t(checked ? "T-5292" : "T-5293");
    return (
      <View
        key={item.code}
        style={
          reservation
            ? {
                paddingVertical: 10,
                paddingHorizontal: 12,
                gap: 6,
                backgroundColor: last?.code === item.code ? c.selected : c.surface,
                borderTopColor: c.line,
                borderTopWidth: 1,
              }
            : { gap: 6, padding: 14, backgroundColor: c.surface, borderRadius: 12 }
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Label kind="card">{item.name}</Label>
            <Label kind="secondary" selectable>
              {[item.code, item.place].filter(Boolean).join(" · ")}
            </Label>
          </View>
          {reservation &&
            (checked ? (
              <Pressable
                disabled={blocked}
                accessibilityRole="button"
                accessibilityLabel={[state, item.name, t("T-4373"), item.code].join(". ")}
                onPress={() => remove(item)}
                style={({ pressed }) => ({
                  minHeight: 48,
                  justifyContent: "center",
                  alignItems: "flex-end",
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Label kind="label">{state}</Label>
                <Label kind="secondary" style={{ textDecorationLine: "underline" }}>
                  {t("T-4373")}
                </Label>
              </Pressable>
            ) : (
              <Label kind="label" color={c.muted}>
                {state}
              </Label>
            ))}
        </View>
        {checked &&
          (returning && item.unitId ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Label>{t("T-4379")}</Label>
              <Switch
                accessibilityLabel={t("T-4379")}
                disabled={blocked}
                value={draft?.damaged.includes(item.code) ?? false}
                onValueChange={(on) =>
                  edit({
                    damaged: on
                      ? [...(draft?.damaged ?? []), item.code]
                      : (draft?.damaged ?? []).filter((v) => v !== item.code),
                  })
                }
              />
            </View>
          ) : (
            returning && (
              <>
                <Label>
                  {t("T-4377")} · {item.quantity}
                </Label>
                {(["quantities", "damagedQuantities"] as const).map((key) => {
                  const label = t(key === "quantities" ? "T-4378" : "T-4379");
                  return (
                    <View key={key} style={{ gap: 4 }}>
                      <Label>{label}</Label>
                      <TextInput
                        style={fieldStyle}
                        accessibilityLabel={label}
                        editable={!blocked}
                        keyboardType="number-pad"
                        value={String(
                          draft?.[key][item.lineId] ?? (key === "quantities" ? item.quantity : 0),
                        )}
                        onChangeText={(s) => {
                          if (/^\d{0,5}$/.test(s))
                            edit({ [key]: { ...draft?.[key], [item.lineId]: Number(s) } });
                        }}
                      />
                    </View>
                  );
                })}
              </>
            )
          ))}
        {!reservation && (
          <Button
            secondary
            disabled={blocked}
            label={t("T-4373")}
            accessibilityLabel={`${t("T-4373")} ${item.code}`}
            onPress={() => remove(item)}
          />
        )}
      </View>
    );
  }
  const note = returning && (
    <>
      <Label>{t("T-4380")}</Label>
      <TextInput
        style={fieldStyle}
        accessibilityLabel={t("T-4380")}
        value={draft?.note ?? ""}
        onChangeText={(note) => edit({ note })}
        editable={!blocked}
        maxLength={2000}
        multiline
      />
    </>
  );
  const message = notice ? (
    <Label kind="secondary" accessibilityLiveRegion="polite">
      {notice}
    </Label>
  ) : null;
  const confirm = (
    <Button
      label={t(
        returning ? (reservation && plan.partial && plan.count ? "T-5294" : "T-4376") : "T-4375",
      )}
      disabled={reservation ? !plan.ready && !draft?.pending : !draft?.scans.length}
      busy={busy}
      onPress={() => void send()}
    />
  );
  if (!reservation)
    return (
      <View style={{ gap: 12 }}>
        <Label kind="section">{t(returning ? "T-4376" : "T-4375")}</Label>
        {scanner}
        {latest}
        <Label kind="section">{t("T-4374")}</Label>
        {row.map(material)}
        {note}
        {message}
        <ErrorText text={error} />
        {confirm}
      </View>
    );
  const summary = (
    <Card>
      {reservation.meta && (
        <Label kind="label" color={c.muted}>
          {reservation.meta}
        </Label>
      )}
      <Label kind="section">{reservation.title}</Label>
      {reservation.detail && <Label kind="secondary">{reservation.detail}</Label>}
    </Card>
  );
  const progress = t("T-5291", { n: plan.count, total: plan.items.length });
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: split ? "row" : "column",
        gap: 16,
        alignItems: split ? "flex-start" : "stretch",
      }}
    >
      {!split && summary}
      <Card style={split ? { width: readerWidth } : undefined}>
        <Label kind="section">{t("T-5290")}</Label>
        <Label kind="secondary">{t("T-4383")}</Label>
        {scanner}
        <ErrorText text={error} />
      </Card>
      <View style={[{ gap: 12 }, split && { width: width - readerWidth - 16 }]}>
        {split && summary}
        <Card>
          <Label kind="section">{t("T-4374")}</Label>
          <Label kind="card" accessibilityLiveRegion="polite">
            {progress}
          </Label>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={progress}
            accessibilityValue={{ min: 0, max: plan.items.length, now: plan.count }}
            style={{ height: 6, borderRadius: 4, overflow: "hidden", backgroundColor: c.subtle }}
          >
            <View
              style={{
                width: `${plan.items.length ? (plan.count / plan.items.length) * 100 : 0}%`,
                height: 6,
                backgroundColor: c.orange,
              }}
            />
          </View>
          {latest}
          {message}
          {note}
          <ErrorText text={plan.error ? t(plan.error) : null} />
          {confirm}
          {plan.items.map(material)}
        </Card>
      </View>
    </View>
  );
}
