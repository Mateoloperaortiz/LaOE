"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/shared/copy/client";
import {
  type Candidate,
  type CheckoutInput,
  candidatesOf,
  type Draft,
  type Place,
  type Reservation,
  type ReturnInput,
  returnLinesOf,
  type UpdateDraft,
  useDraft,
} from "./draft";
import { useScanner } from "./useScanner";

type Line = Reservation["lines"][number];
type Result = { ok: boolean; error?: string };

// La consola de entregas y devoluciones del CML (ADR-191). Leer un código no mueve nada: el
// movimiento se guarda al confirmar, con una clave que el servidor no repite, y la confirmación que
// se quedó sin señal vuelve a salir sola al recuperarla.
export function ConsolaEntrega({
  reservation,
  places,
  checkout,
  receive,
}: {
  reservation: Reservation;
  places: Record<string, Place>;
  checkout: (input: CheckoutInput) => Promise<Result>;
  receive: (input: ReturnInput) => Promise<Result>;
}) {
  const router = useRouter();
  const { draft, restored, update, clear } = useDraft(
    `oe-inventario-${reservation.id}-${reservation.status}`,
  );
  const [code, setCode] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; failure: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const scanner = useScanner(add, () => fail(t("T-4368")));
  const out = reservation.status === "OUT";
  const candidates = candidatesOf(reservation, places);

  function fail(text: string) {
    setNotice({ text, failure: true });
  }

  function add(raw: string) {
    const value = raw.trim().toUpperCase();
    if (!candidates.some((entry) => entry.code === value)) return fail(t("T-4371"));
    setLast(value);
    setCode("");
    setNotice(draft.scans.includes(value) ? { text: t("T-4372"), failure: false } : null);
    update((current) =>
      current.scans.includes(value) ? current : { ...current, scans: [value, ...current.scans] },
    );
    if ("vibrate" in navigator) navigator.vibrate(40);
  }

  function send() {
    const common = { reservationId: reservation.id, requestId: draft.requestId };
    if (!out)
      return checkout({
        ...common,
        collectorId: reservation.collectorId,
        barcodes: draft.scans,
      });
    const note = draft.note.trim();
    return receive({
      ...common,
      ...(note ? { note } : {}),
      lines: returnLinesOf(reservation, candidates, draft),
    });
  }

  function keepPending() {
    update((current) => ({ ...current, pending: true }));
    fail(t("T-5073"));
  }

  async function confirm() {
    if (saving || draft.scans.length === 0) return;
    scanner.stop();
    if (!navigator.onLine) return keepPending();
    setSaving(true);
    setNotice(null);
    try {
      const result = await send();
      if (result.ok) {
        clear();
        setLast(null);
        setNotice({ text: t("T-4302"), failure: false });
        router.refresh();
      } else {
        update((current) => ({ ...current, pending: false }));
        fail(result.error ?? t("T-4393"));
      }
    } catch {
      keepPending();
    } finally {
      setSaving(false);
    }
  }

  const retry = useRef(() => {});
  retry.current = () => {
    if (draft.pending) void confirm();
  };
  useEffect(() => {
    const onOnline = () => retry.current();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  const lastEntry = candidates.find((entry) => entry.code === last);
  return (
    <div className="flex flex-col gap-4 pb-28">
      {restored ? <p className="text-sm text-tinta-secundaria">{t("T-5072")}</p> : null}
      <p className="text-sm text-tinta-secundaria">{t("T-4383")}</p>
      <Camera scanner={scanner} disabled={saving} />
      {lastEntry ? <LastScan entry={lastEntry} /> : null}
      <CodeForm code={code} setCode={setCode} disabled={saving} onSubmit={() => add(code)} />
      <section aria-labelledby="revisados" className="flex flex-col gap-2">
        <h3 id="revisados" className="font-semibold">
          {t("T-4374")}
        </h3>
        <ul className="flex list-none flex-col gap-2 p-0">
          {draft.scans.map((value) => {
            const entry = candidates.find((candidate) => candidate.code === value);
            return entry ? (
              <ScannedItem
                key={value}
                entry={entry}
                damaged={out && entry.unitId ? draft.damaged.includes(value) : undefined}
                disabled={saving}
                update={update}
              />
            ) : null;
          })}
        </ul>
      </section>
      {out ? <ReturnDetails lines={reservation.lines} draft={draft} update={update} /> : null}
      {notice ? (
        <p
          role={notice.failure ? "alert" : "status"}
          className={`rounded-control p-3 text-sm font-semibold ${
            notice.failure ? "bg-error-fondo text-error" : "bg-exito-fondo text-exito"
          }`}
        >
          {notice.text}
        </p>
      ) : null}
      <div className="sticky bottom-4 z-10 rounded-tarjeta bg-superficie p-3 sombra-flota">
        <button
          type="button"
          className="boton-primario min-h-12 w-full"
          disabled={saving || draft.scans.length === 0}
          onClick={() => void confirm()}
        >
          {t(saving ? "T-4400" : out ? "T-4376" : "T-4375")}
        </button>
      </div>
    </div>
  );
}

function Camera({
  scanner: { video, scanning, start, stop },
  disabled,
}: {
  scanner: ReturnType<typeof useScanner>;
  disabled: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {scanning ? (
          <button type="button" className="boton-secundario min-h-11" onClick={stop}>
            {t("T-4367")}
          </button>
        ) : (
          <button
            type="button"
            className="boton-primario min-h-11"
            disabled={disabled}
            onClick={() => void start()}
          >
            {t("T-4366")}
          </button>
        )}
      </div>
      <video
        ref={video}
        playsInline
        muted
        hidden={!scanning}
        className="aspect-[4/3] w-full rounded-tarjeta bg-black object-cover"
      >
        <track kind="captions" />
      </video>
    </>
  );
}

function CodeForm({
  code,
  setCode,
  disabled,
  onSubmit,
}: {
  code: string;
  setCode: (code: string) => void;
  disabled: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-semibold">{t("T-4369")}</span>
        <input
          value={code}
          maxLength={160}
          autoCapitalize="characters"
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => setCode(event.target.value)}
          className="campo min-h-11"
        />
      </label>
      <button
        type="submit"
        className="boton-secundario min-h-11"
        disabled={disabled || !code.trim()}
      >
        {t("T-4370")}
      </button>
    </form>
  );
}

function PlaceLine({ place, className }: { place: Place | null; className: string }) {
  return place ? (
    <p className={className}>
      {place.location} · {place.box}
    </p>
  ) : null;
}

function LastScan({ entry }: { entry: Candidate }) {
  return (
    <section
      aria-labelledby="ultima-lectura"
      className="flex flex-col gap-1 rounded-tarjeta bg-info-fondo p-4 text-estado-tinta"
    >
      <h3 id="ultima-lectura" className="text-sm">
        {t("T-5071")}
      </h3>
      <p className="text-lg font-semibold">{entry.name}</p>
      <PlaceLine place={entry.place} className="text-lg" />
    </section>
  );
}

// `damaged` solo llega al recibir una unidad: es lo único que se marca dañado aquí.
function ScannedItem({
  entry,
  damaged,
  disabled,
  update,
}: {
  entry: Candidate;
  damaged: boolean | undefined;
  disabled: boolean;
  update: UpdateDraft;
}) {
  const without = (codes: string[]) => codes.filter((code) => code !== entry.code);
  return (
    <li className="flex items-start justify-between gap-3 rounded-tarjeta bg-superficie p-3 sombra-flota">
      <div className="min-w-0">
        <p className="font-semibold">
          {entry.name} · {entry.quantity}
        </p>
        <PlaceLine place={entry.place} className="text-sm" />
        <p className="text-xs text-tinta-secundaria">
          <code>{entry.code}</code>
        </p>
        {damaged !== undefined ? (
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={damaged}
              onChange={(event) =>
                update((current) => ({
                  ...current,
                  damaged: event.target.checked
                    ? [...current.damaged, entry.code]
                    : without(current.damaged),
                }))
              }
            />
            {t("T-4379")}
          </label>
        ) : null}
      </div>
      <button
        type="button"
        className="boton-secundario min-h-11 shrink-0"
        disabled={disabled}
        aria-label={`${t("T-4373")} ${entry.code}`}
        onClick={() =>
          update((current) => ({
            ...current,
            scans: without(current.scans),
            damaged: without(current.damaged),
          }))
        }
      >
        {t("T-4373")}
      </button>
    </li>
  );
}

type DraftProps = { draft: Draft; update: UpdateDraft };

function ReturnDetails({ lines, draft, update }: DraftProps & { lines: Line[] }) {
  return (
    <>
      {lines
        .filter((line) => line.mode === "QUANTITY" && draft.scans.includes(line.barcode))
        .map((line) => (
          <ReturnedQuantity key={line.id} line={line} draft={draft} update={update} />
        ))}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("T-4380")}</span>
        <textarea
          maxLength={2000}
          rows={3}
          value={draft.note}
          onChange={(event) => update((current) => ({ ...current, note: event.target.value }))}
          className="campo"
        />
      </label>
    </>
  );
}

function ReturnedQuantity({ line, draft, update }: DraftProps & { line: Line }) {
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="col-span-2 font-semibold">
        {line.itemName} · {t("T-4377")}: {line.outstanding}
      </legend>
      <QuantityInput
        label={t("T-4378")}
        min="1"
        max={line.outstanding}
        value={draft.quantities[line.id] ?? line.outstanding}
        onChange={(value) =>
          update((current) => ({
            ...current,
            quantities: { ...current.quantities, [line.id]: value },
          }))
        }
      />
      <QuantityInput
        label={t("T-4379")}
        min="0"
        max={line.outstanding}
        value={draft.damagedQuantities[line.id] ?? 0}
        onChange={(value) =>
          update((current) => ({
            ...current,
            damagedQuantities: { ...current.damagedQuantities, [line.id]: value },
          }))
        }
      />
    </fieldset>
  );
}

function QuantityInput({
  label,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  min: string;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step="1"
        required
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="campo min-h-11"
      />
    </label>
  );
}
