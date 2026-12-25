"use client";

import { type FormEvent, useState, useTransition } from "react";
import type { GhReviewRubric } from "@/modules/people";
import { t } from "@/shared/copy/client";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea } from "@/shared/ui/Field";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { saveGhRubricAction } from "./actions";
import { type GhReviewFields, readReviewReply, reviewPacket } from "./packet";

type Props = { rubric: GhReviewRubric; fields: GhReviewFields };

export function GhReview({ rubric, fields }: Props) {
  const [editing, setEditing] = useState(!rubric.revision);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const name = rubric.kind === "SANCTION" ? t("T-5762") : t("T-5763");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveGhRubricAction(data);
      setError(result.error);
      if (!result.error) {
        setEditing(false);
        setSaved(true);
      }
    });
  }

  return (
    <details className="min-w-0 rounded-control border border-linea-tenue px-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold text-titulo">{t("T-5760")}</summary>
      <div className="flex flex-col gap-3 pb-3">
        <p>{t("T-5761")}</p>
        {rubric.revision ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{t("T-5770", { nombre: name, n: rubric.revision })}</strong>
            <Button
              variant="enlace"
              area="operacion"
              aria-expanded={editing}
              onClick={() => {
                setSaved(false);
                setEditing(!editing);
                setError(null);
              }}
            >
              {editing ? t("T-254") : t("T-5765")}
            </Button>
          </div>
        ) : (
          <p>{t("T-5764")}</p>
        )}
        {editing ? (
          <form method="post" className="flex flex-col gap-3" onSubmit={save}>
            <HiddenFields values={{ kind: rubric.kind, revision: String(rubric.revision) }} />
            <Field id="gh-rubrica" label={name} help={t("T-5766")} error={error}>
              <TextArea
                id="gh-rubrica"
                name="criteria"
                rows={5}
                maxLength={2450}
                required
                defaultValue={rubric.criteria.join("\n")}
                readOnly={pending}
              />
            </Field>
            <Button area="operacion" variant="secundaria" type="submit" disabled={pending}>
              {t("T-5767")}
            </Button>
          </form>
        ) : (
          <>
            {saved && <output>{t("T-5798")}</output>}
            <Checklist key={rubric.revision} rubric={rubric} fields={fields} />
          </>
        )}
      </div>
    </details>
  );
}

function Checklist({ rubric, fields }: Props) {
  const [draft, setDraft] = useState<{ code: string; text: string } | null>(null);
  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    setDraft({
      code,
      text: reviewPacket(fields, rubric.criteria, new FormData(event.currentTarget), code),
    });
  }
  return (
    <>
      <form
        method="post"
        className="flex flex-col gap-3"
        onSubmit={prepare}
        onChange={() => setDraft(null)}
      >
        <p>{t("T-5771")}</p>
        {rubric.criteria.map((criterion, index) => {
          const key = `C${index + 1}`;
          return (
            <Field
              key={criterion}
              id={key}
              label={t("T-5796", { n: index + 1, criterio: criterion })}
            >
              <Select id={key} name={key} defaultValue="" required>
                <option value="" disabled>
                  {t("T-5772")}
                </option>
                <option>{t("T-5773")}</option>
                <option>{t("T-5774")}</option>
                <option>{t("T-5775")}</option>
                <option>{t("T-5776")}</option>
              </Select>
            </Field>
          );
        })}
        {!draft && (
          <Button area="operacion" variant="secundaria" type="submit">
            {t("T-5777")}
          </Button>
        )}
      </form>
      {draft && <Exchange key={draft.code} {...draft} discard={() => setDraft(null)} />}
    </>
  );
}

function Exchange({ code, text, discard }: { code: string; text: string; discard: () => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [result, setResult] = useState<ReturnType<typeof readReviewReply>>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(t("T-5782"));
    } catch {
      setFeedback(t("T-5783"));
    }
  }
  return (
    <>
      <Field id="gh-consulta" label={t("T-5778")} help={t("T-5797")}>
        <TextArea id="gh-consulta" rows={9} readOnly value={text} />
      </Field>
      <label className="flex gap-2">
        <input
          type="checkbox"
          className="size-5 shrink-0"
          checked={confirmed}
          onChange={(event) => {
            setConfirmed(event.target.checked);
            setResult(undefined);
            setFeedback("");
          }}
        />
        {t("T-5779")}
      </label>
      <Button area="operacion" variant="secundaria" disabled={!confirmed} onClick={copy}>
        {t("T-5780")}
      </Button>
      {feedback && <output>{feedback}</output>}
      <p>{t("T-5781")}</p>
      <a
        className="text-enlace underline"
        href="/skills/revisar-aval-gh/SKILL.md"
        download="SKILL.md"
      >
        {t("T-5792")}
      </a>
      {confirmed && (
        <form
          method="post"
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const reply = new FormData(event.currentTarget).get("reply");
            setResult(readReviewReply(typeof reply === "string" ? reply : "", code));
          }}
        >
          <Field id="gh-respuesta" label={t("T-5784")} error={result === null ? t("T-5786") : null}>
            <TextArea
              id="gh-respuesta"
              name="reply"
              required
              maxLength={4096}
              rows={4}
              autoComplete="off"
              spellCheck={false}
              onChange={() => setResult(undefined)}
            />
          </Field>
          <Button area="operacion" variant="secundaria" type="submit">
            {t("T-5785")}
          </Button>
          {result && (
            <div className="flex flex-col gap-2 wrap-anywhere" aria-live="polite">
              <h3 className="font-semibold">{t("T-5787")}</h3>
              <p>{result.resumen}</p>
              <strong>
                {result.recomendacion === "APROBAR"
                  ? t("T-5788")
                  : result.recomendacion === "NO_APROBAR"
                    ? t("T-5789")
                    : t("T-5790")}
              </strong>
              <p>{result.fundamento}</p>
              <p className="text-tinta-secundaria">{t("T-5791")}</p>
            </div>
          )}
        </form>
      )}
      <Button area="operacion" variant="enlace" onClick={discard}>
        {t("T-5795")}
      </Button>
    </>
  );
}
