"use client";

import { type CSSProperties, type ReactNode, type RefObject, useEffect, useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { COLOR_ROUNDS, COLOR_WATCH_MS } from "../color-engine";
import type { ColorRoundResult, ColorRunView, HslColor } from "../color-types";
import styles from "./ColorGame.module.css";
import { GamePreview } from "./GamePreview";
import { prizeLabel } from "./game-copy";

// Lo que se pinta en cada fase de `ColorGame`, que lleva la partida y habla con la casa.

const HUES = [0, 60, 120, 180, 240, 300, 360];
const INITIAL_MIX: HslColor = { h: 180, s: 50, l: 50 };
const formatAccuracy = (value: number) =>
  value.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const colorCss = ({ h, s, l }: HslColor) => `hsl(${h} ${s}% ${l}%)`;

function Swatch({ color, label }: { color: HslColor; label: string }) {
  return (
    <div
      className={styles.swatch}
      role="img"
      aria-label={label}
      style={{ background: colorCss(color) }}
    />
  );
}

function Comparison({ result }: { result: ColorRoundResult }) {
  return (
    <div className={styles.comparison}>
      {[
        { name: t("T-3509"), color: result.target },
        { name: t("T-3503"), color: result.answer },
      ].map(({ name, color }) => (
        <figure key={name}>
          <Swatch color={color} label={name} />
          <figcaption>{name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

type PrimaryButtonProps = {
  disabled: boolean;
  /** Sin él, el botón envía su formulario. */
  onClick?: () => void;
  children: ReactNode;
};

export function PrimaryButton({ disabled, onClick, children }: PrimaryButtonProps) {
  return (
    <button
      type={onClick ? "button" : "submit"}
      className={styles.primary}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      <ArrowRightIcon />
    </button>
  );
}

/** El título de la fase, que recibe el foco cuando cambia. */
type HeadingRef = RefObject<HTMLHeadingElement | null>;

function PhaseTitle({ heading, children }: { heading: HeadingRef; children: string }) {
  return (
    <h2 ref={heading} tabIndex={-1} className={styles.title}>
      {children}
    </h2>
  );
}

export function RoundsBar({ run }: { run: ColorRunView | null }) {
  return (
    <div className={styles.bar}>
      <p>{t("T-3495")}</p>
      {run ? (
        <p className={styles.rounds}>
          <span className="sr-only">{t("T-3528", { n: run.round, total: COLOR_ROUNDS })}</span>
          {Array.from({ length: COLOR_ROUNDS }, (_, index) => index + 1).map((round) => (
            <span
              key={round}
              className={styles.roundDot}
              data-current={round === run.round}
              aria-hidden="true"
            >
              {round}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/** El botón para empezar llega como `children`, si se puede jugar. */
export function Ready({ heading, children }: { heading: HeadingRef; children: ReactNode }) {
  return (
    <div className={styles.ready}>
      <div>
        <PhaseTitle heading={heading}>{t("T-3496")}</PhaseTitle>
        <p className={styles.description}>{t("T-3497")}</p>
        {children}
      </div>
      <div className={styles.readyArt}>
        <GamePreview game="COLOR" featured />
      </div>
    </div>
  );
}

type WatchProps = {
  heading: HeadingRef;
  target: HslColor;
  roundKey: string;
  onWatched: (roundKey: string) => void;
};

export function Watch({ heading, target, roundKey, onWatched }: WatchProps) {
  const [remaining, setRemaining] = useState(Math.ceil(COLOR_WATCH_MS / 1000));

  // Tres segundos visibles desde el primer paint; la latencia no se los quita a la persona.
  // Ocultar la pestaña pausa el tiempo restante, sin reiniciar la observación ni revelar otro color.
  useEffect(() => {
    let elapsed = 0;
    let previous: number | null = null;
    let frame = 0;
    let visible = document.visibilityState === "visible";
    const onVisibilityChange = () => {
      visible = document.visibilityState === "visible";
      previous = null;
    };
    const tick = (now: number) => {
      if (visible && previous !== null) elapsed += now - previous;
      previous = visible ? now : null;
      const left = Math.max(0, COLOR_WATCH_MS - elapsed);
      setRemaining(Math.ceil(left / 1000));
      if (left === 0) onWatched(roundKey);
      else frame = requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [roundKey, onWatched]);

  return (
    <div className={`${styles.panel} ${styles.watch}`}>
      <Swatch color={target} label={t("T-3499")} />
      <div>
        <PhaseTitle heading={heading}>{t("T-3500")}</PhaseTitle>
        <p className={styles.description}>{t("T-3501")}</p>
        <span className={styles.seconds} aria-hidden="true">
          {t("T-3527", { n: remaining })}
        </span>
      </div>
    </div>
  );
}

type MixSliderProps = {
  channel: keyof HslColor;
  mix: HslColor;
  label: string | undefined;
  /** Los colores que recorre el control con la mezcla de este momento. */
  track: string[];
  onChange: (mix: HslColor) => void;
};

function MixSlider({ channel, mix, label, track, onChange }: MixSliderProps) {
  const id = `color-${channel}`;
  const sliderStyle: CSSProperties & { "--slider-track": string } = {
    "--slider-track": `linear-gradient(to right, ${track.join(", ")})`,
  };
  return (
    <div>
      <div className={styles.controlLabel}>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} aria-hidden="true">
          {mix[channel]}
          {channel === "h" ? "°" : "%"}
        </output>
      </div>
      <input
        id={id}
        name={channel}
        type="range"
        min={0}
        max={channel === "h" ? 360 : 100}
        step={1}
        value={mix[channel]}
        onChange={(event) => onChange({ ...mix, [channel]: Number(event.target.value) })}
        className={styles.slider}
        style={sliderStyle}
      />
    </div>
  );
}

type MixerProps = {
  heading: HeadingRef;
  disabled: boolean;
  sending: boolean;
  onSubmit: (mix: HslColor) => void;
};

export function Mixer({ heading, disabled, sending, onSubmit }: MixerProps) {
  const [mix, setMix] = useState(INITIAL_MIX);
  const [hueLabel, saturationLabel, lightnessLabel] = tList("T-3506");
  const { h, s } = mix;
  return (
    <ActionForm
      className={`${styles.panel} ${styles.mix}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit(mix);
      }}
    >
      <div className={styles.mixPreview}>
        <Swatch color={mix} label={t("T-3503")} />
        <p>{t("T-3504")}</p>
      </div>
      <div>
        <PhaseTitle heading={heading}>{t("T-3505")}</PhaseTitle>
        <p className={styles.description}>{t("T-3507")}</p>
        <fieldset className={styles.controls} disabled={disabled}>
          <legend className="sr-only">{t("T-3507")}</legend>
          <MixSlider
            channel="h"
            mix={mix}
            label={hueLabel}
            track={HUES.map((hue) => `hsl(${hue} 80% 50%)`)}
            onChange={setMix}
          />
          <MixSlider
            channel="s"
            mix={mix}
            label={saturationLabel}
            track={[`hsl(${h} 0% 50%)`, `hsl(${h} 100% 50%)`]}
            onChange={setMix}
          />
          <MixSlider
            channel="l"
            mix={mix}
            label={lightnessLabel}
            track={[`hsl(${h} ${s}% 0%)`, `hsl(${h} ${s}% 50%)`, `hsl(${h} ${s}% 100%)`]}
            onChange={setMix}
          />
        </fieldset>
        <div className={styles.actions}>
          <PrimaryButton disabled={disabled}>{t(sending ? "T-3520" : "T-3508")}</PrimaryButton>
        </div>
      </div>
    </ActionForm>
  );
}

type RoundResultProps = {
  heading: HeadingRef;
  result: ColorRoundResult;
  /** El botón para seguir. */
  children: ReactNode;
};

export function RoundResult({ heading, result, children }: RoundResultProps) {
  return (
    <div className={styles.panel}>
      <div className={styles.result}>
        <div>
          <PhaseTitle heading={heading}>{t("T-3510")}</PhaseTitle>
          <p className={styles.description}>
            {t("T-3528", { n: result.round, total: COLOR_ROUNDS })}
          </p>
        </div>
        <div>
          <span className={styles.score}>{formatAccuracy(result.accuracy)}%</span>
          <p className={styles.scoreCaption}>{t("T-3512")}</p>
        </div>
      </div>
      <Comparison result={result} />
      <div className={styles.actions}>{children}</div>
    </div>
  );
}

type FinalProps = {
  heading: HeadingRef;
  run: ColorRunView;
  average: number;
  /** El botón para jugar otra vez, si se puede. */
  children: ReactNode;
};

export function Final({ heading, run, average, children }: FinalProps) {
  return (
    <div>
      <div className={styles.final}>
        <PhaseTitle heading={heading}>{t("T-3514")}</PhaseTitle>
        <output
          className={styles.score}
          aria-live="off"
          aria-label={t("T-3526", { n: formatAccuracy(average) })}
        >
          {formatAccuracy(average)}%
        </output>
        <p className={styles.scoreCaption}>{t("T-3515")}</p>
        <p className={styles.description}>{t("T-3516")}</p>
        <p className={styles.award}>
          {run.points > 0 ? t("T-3523", { premio: prizeLabel(run.points) }) : t("T-3548")}
        </p>
        {children}
      </div>
      <ol className={styles.history}>
        {run.results.map((result) => (
          <li key={result.round}>
            <p>{t("T-3536", { ronda: result.round, n: formatAccuracy(result.accuracy) })}</p>
            <Comparison result={result} />
          </li>
        ))}
      </ol>
    </div>
  );
}
