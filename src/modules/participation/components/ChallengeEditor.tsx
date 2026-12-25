"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAdminFormState } from "@/shared/admin-kit/AdminFormDrafts";
import { t, tLabels, tList } from "@/shared/copy/client";
import { PlusIcon } from "@/shared/ui/icons/PlusIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { CHALLENGE_KINDS, type ChallengeAudience, type ChallengeKind } from "../gamification-types";

// Editor del admin para retos (ADR-067): serializa las preguntas como JSON en un input oculto y
// deja solo título y descripción editables cuando el reto ya está publicado.

export interface ChallengeQuestionDraft {
  prompt: string;
  options: string[];
  correctIndex: number;
}

export interface ChallengeEditorInitial {
  kind: ChallengeKind;
  title: string;
  description: string;
  audience: ChallengeAudience;
  audienceCommitteeIds: string[];
  opensAt: string;
  closesAt: string;
  basePoints: number;
  passPercent: number | null;
  occasionId: string | null;
  questions: ChallengeQuestionDraft[];
}

export interface ChallengeEditorProps {
  initial: ChallengeEditorInitial;
  occasions: Array<{ id: string; label: string }>;
  committees: Array<{ id: string; name: string }>;
  /** Publicado: formato, público, ventana, premio, umbral, ocasión y preguntas quedan congelados. */
  locked: boolean;
  defaults: { trivia: number; presential: number; evidence: number; passPercent: number };
}

interface EditorState {
  kind: ChallengeKind;
  audience: ChallengeAudience;
  committeeIds: string[];
  questions: ChallengeQuestionDraft[];
}

// No hay tupla canónica de las audiencias: el orden vive acá, y lo cuida la tabla de
// tests/unit/enum-label-pairs.test.ts.
const AUDIENCES = [
  "ALL",
  "NEW",
  "VETERAN",
  "COMMITTEES",
] as const satisfies readonly ChallengeAudience[];
const inputClass =
  "w-full rounded-xl border-2 border-borde bg-fondo px-3 py-2 text-tinta focus:border-titulo focus:outline-none disabled:opacity-60";

/** Un campo con su rótulo encima. */
function Labeled({ label, children }: { label: string | undefined; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega como hijo.
    <label className="flex flex-col gap-1">
      <span className="eyebrow text-xs">{label}</span>
      {children}
    </label>
  );
}

/** Un control deshabilitado no viaja en el formulario: lo congelado va también oculto. */
function FrozenFields({ initial }: { initial: ChallengeEditorInitial }) {
  return (
    <>
      <input type="hidden" name="kind" value={initial.kind} />
      <input type="hidden" name="audience" value={initial.audience} />
      <input type="hidden" name="opensAt" value={initial.opensAt} />
      <input type="hidden" name="closesAt" value={initial.closesAt} />
      <input type="hidden" name="basePoints" value={initial.basePoints} />
      <input type="hidden" name="passPercent" value={initial.passPercent ?? ""} />
      <input type="hidden" name="occasionId" value={initial.occasionId ?? ""} />
    </>
  );
}

/** La ventana y los puntos. */
function Schedule({
  initial,
  locked,
  defaults,
}: Pick<ChallengeEditorProps, "initial" | "locked" | "defaults">) {
  const [, , , , , opensLabel, closesLabel, pointsLabel] = tList("T-2504");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Labeled label={opensLabel}>
          <input
            name="opensAt"
            type="datetime-local"
            required
            disabled={locked}
            defaultValue={initial.opensAt}
            className={inputClass}
          />
        </Labeled>
        <Labeled label={closesLabel}>
          <input
            name="closesAt"
            type="datetime-local"
            required
            disabled={locked}
            defaultValue={initial.closesAt}
            className={inputClass}
          />
        </Labeled>
      </div>

      <Labeled label={pointsLabel}>
        <input
          name="basePoints"
          type="number"
          min={0}
          max={20}
          step={1}
          required
          disabled={locked}
          defaultValue={initial.basePoints}
          className={inputClass}
        />
        <span className="text-xs text-tinta-suave">
          {t("T-2505", {
            trivia: defaults.trivia,
            presencial: defaults.presential,
            evidencia: defaults.evidence,
          })}
        </span>
      </Labeled>
    </>
  );
}

/** Lo propio del formato: el umbral de la trivia o la ocasión del reto presencial. */
function KindFields({
  kind,
  initial,
  occasions,
  locked,
  defaults,
}: Omit<ChallengeEditorProps, "committees"> & { kind: ChallengeKind }) {
  const [, , , , , , , , passLabel, occasionLabel] = tList("T-2504");
  if (kind === "TRIVIA") {
    return (
      <Labeled label={passLabel}>
        <input
          name="passPercent"
          type="number"
          min={1}
          max={100}
          step={1}
          disabled={locked}
          defaultValue={initial.passPercent ?? ""}
          className={inputClass}
        />
        <span className="text-xs text-tinta-suave">{t("T-2506", { n: defaults.passPercent })}</span>
      </Labeled>
    );
  }
  if (kind === "PRESENTIAL") {
    return (
      <Labeled label={occasionLabel}>
        <select
          name="occasionId"
          required
          disabled={locked}
          defaultValue={initial.occasionId ?? ""}
          className={inputClass}
        >
          <option value="">—</option>
          {occasions.map((occasion) => (
            <option key={occasion.id} value={occasion.id}>
              {occasion.label}
            </option>
          ))}
        </select>
        <span className="text-xs text-tinta-suave">{t("T-2584")}</span>
      </Labeled>
    );
  }
  return null;
}

type CommitteesProps = {
  label: string | undefined;
  committees: ChallengeEditorProps["committees"];
  selected: string[];
  locked: boolean;
  onChange: (selected: string[]) => void;
};

function Committees({ label, committees, selected, locked, onChange }: CommitteesProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="eyebrow text-xs">{label}</legend>
      {committees.map((committee) => (
        <label key={committee.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            disabled={locked}
            checked={selected.includes(committee.id)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...selected, committee.id]
                  : selected.filter((id) => id !== committee.id),
              )
            }
          />
          {committee.name}
        </label>
      ))}
    </fieldset>
  );
}

/** Quita una opción y corre la correcta para que siga apuntando a la misma, o a la última. */
function withoutOption(question: ChallengeQuestionDraft, index: number): ChallengeQuestionDraft {
  const { options, correctIndex } = question;
  return {
    ...question,
    options: options.filter((_, i) => i !== index),
    correctIndex:
      correctIndex > index ? correctIndex - 1 : Math.min(correctIndex, options.length - 2),
  };
}

type QuestionProps = {
  question: ChallengeQuestionDraft;
  /** Su posición, que nombra el grupo de la opción correcta. */
  index: number;
  locked: boolean;
  onChange: (question: ChallengeQuestionDraft) => void;
  /** Falta si no se puede quitar: es la única o el reto está publicado. */
  onRemove: (() => void) | undefined;
};

function Question({ question, index, locked, onChange, onRemove }: QuestionProps) {
  const [, , , , quitarPregunta, agregarOpcion] = tList("T-2508");
  const { options } = question;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-borde p-3">
      <input
        required
        maxLength={300}
        disabled={locked}
        value={question.prompt}
        onChange={(event) => onChange({ ...question, prompt: event.target.value })}
        className={inputClass}
      />
      {options.map((option, position) => (
        <div key={`o-${position + 1}`} className="flex items-center gap-2">
          <input
            type="radio"
            name={`correct-${index}`}
            disabled={locked}
            checked={question.correctIndex === position}
            onChange={() => onChange({ ...question, correctIndex: position })}
          />
          <input
            required
            maxLength={120}
            disabled={locked}
            value={option}
            onChange={(event) =>
              onChange({
                ...question,
                options: options.map((text, i) => (i === position ? event.target.value : text)),
              })
            }
            className={inputClass}
          />
          {options.length > 2 && !locked ? (
            <button
              type="button"
              aria-label={t("T-2674")}
              title={t("T-2674")}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-tinta-suave hover:bg-fondo-suave hover:text-tinta"
              onClick={() => onChange(withoutOption(question, position))}
            >
              <XIcon />
            </button>
          ) : null}
        </div>
      ))}
      {options.length < 6 && !locked ? (
        <button
          type="button"
          className="inline-flex items-center gap-1 self-start text-xs underline"
          onClick={() => onChange({ ...question, options: [...options, ""] })}
        >
          <PlusIcon />
          {agregarOpcion}
        </button>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          className="inline-flex items-center gap-1 self-start text-xs text-oe-orange underline"
          onClick={onRemove}
        >
          <XIcon />
          {quitarPregunta}
        </button>
      ) : null}
    </div>
  );
}

type QuestionsProps = {
  questions: ChallengeQuestionDraft[];
  locked: boolean;
  onChange: (questions: ChallengeQuestionDraft[]) => void;
};

function Questions({ questions, locked, onChange }: QuestionsProps) {
  const [, , , agregarPregunta] = tList("T-2508");
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="eyebrow text-xs">{t("T-2509")}</legend>
      {questions.map((question, index) => (
        <Question
          key={`q-${index + 1}`}
          question={question}
          index={index}
          locked={locked}
          onChange={(next) => onChange(questions.map((q, i) => (i === index ? next : q)))}
          onRemove={
            questions.length > 1 && !locked
              ? () => onChange(questions.filter((_, i) => i !== index))
              : undefined
          }
        />
      ))}
      {questions.length < 5 && !locked ? (
        <button
          type="button"
          className="boton-secundario self-start min-h-8 px-3 py-1 text-xs"
          onClick={() =>
            onChange([...questions, { prompt: "", options: ["", ""], correctIndex: 0 }])
          }
        >
          <PlusIcon />
          {agregarPregunta}
        </button>
      ) : null}
    </fieldset>
  );
}

export function ChallengeEditor({
  initial,
  occasions,
  committees,
  locked,
  defaults,
}: ChallengeEditorProps) {
  const [kindLabel, titleLabel, descriptionLabel, audienceLabel, committeesLabel] = tList("T-2504");
  const kinds = tLabels("T-2409", CHALLENGE_KINDS);
  const audiences = tLabels("T-2411", AUDIENCES);
  // Tras un error el formulario se remonta: se retoma lo elegido para que el borrador encaje.
  const memory = useAdminFormState<EditorState>("reto");
  const [saved] = useState(() => memory.read());
  const [kind, setKind] = useState<ChallengeKind>(saved?.kind ?? initial.kind);
  const [audience, setAudience] = useState<ChallengeAudience>(saved?.audience ?? initial.audience);
  const [committeeIds, setCommitteeIds] = useState<string[]>(
    saved?.committeeIds ?? initial.audienceCommitteeIds,
  );
  const [questions, setQuestions] = useState<ChallengeQuestionDraft[]>(
    saved?.questions ?? initial.questions,
  );
  const fields = useRef<HTMLFieldSetElement>(null);
  const { write, clear } = memory;
  // Consumido al montar: un segundo error sin reenviar el editor muestra lo guardado.
  useEffect(() => clear(), [clear]);
  useEffect(() => {
    const form = fields.current?.form;
    if (!form) return;
    const capture = () => write({ kind, audience, committeeIds, questions });
    form.addEventListener("submit", capture, true);
    return () => form.removeEventListener("submit", capture, true);
  }, [write, kind, audience, committeeIds, questions]);

  return (
    <fieldset ref={fields} className="flex flex-col gap-5">
      <input type="hidden" name="questionsJson" value={JSON.stringify(questions)} />
      {committeeIds.map((id) => (
        <input key={id} type="hidden" name="audienceCommitteeIds" value={id} />
      ))}
      {locked ? <FrozenFields initial={initial} /> : null}

      <Labeled label={kindLabel}>
        <select
          name="kind"
          required
          value={kind}
          disabled={locked}
          onChange={(event) => setKind(event.target.value as ChallengeKind)}
          className={inputClass}
        >
          {CHALLENGE_KINDS.map((value) => (
            <option key={value} value={value}>
              {kinds[value] ?? value}
            </option>
          ))}
        </select>
      </Labeled>

      <Labeled label={titleLabel}>
        <input
          name="title"
          required
          maxLength={120}
          defaultValue={initial.title}
          className={inputClass}
        />
      </Labeled>

      <Labeled label={descriptionLabel}>
        <textarea
          name="description"
          rows={4}
          maxLength={4000}
          defaultValue={initial.description}
          className={inputClass}
        />
      </Labeled>

      <Labeled label={audienceLabel}>
        <select
          name="audience"
          required
          value={audience}
          disabled={locked}
          onChange={(event) => setAudience(event.target.value as ChallengeAudience)}
          className={inputClass}
        >
          {AUDIENCES.map((value) => (
            <option key={value} value={value}>
              {audiences[value] ?? value}
            </option>
          ))}
        </select>
      </Labeled>

      {audience === "COMMITTEES" ? (
        <Committees
          label={committeesLabel}
          committees={committees}
          selected={committeeIds}
          locked={locked}
          onChange={setCommitteeIds}
        />
      ) : null}

      <Schedule initial={initial} locked={locked} defaults={defaults} />

      <KindFields
        kind={kind}
        initial={initial}
        occasions={occasions}
        locked={locked}
        defaults={defaults}
      />
      {kind === "TRIVIA" ? (
        <Questions questions={questions} locked={locked} onChange={setQuestions} />
      ) : null}
    </fieldset>
  );
}
