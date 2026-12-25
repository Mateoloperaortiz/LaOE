"use client";

import {
  type ButtonHTMLAttributes,
  Fragment,
  type MouseEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { t, tList } from "@/shared/copy/client";
import styles from "./committee-podium.module.css";

/** Valores ya calculados y formateados por el servidor; el cliente solo abre el detalle. */
export interface CommitteePodiumEntry {
  id: string;
  rank: number;
  name: string;
  score: string;
  rawScore: string;
  adjustment: string;
  occasions: number;
  rankingMetric: "COMBINED" | "ATTENDANCE";
  attendanceScore: string;
  ghAverage: string | null;
  ghTotal: string | null;
  activeMembers: number | null;
  ghNormalized: string | null;
  attendanceNormalized: string | null;
  ghContribution: string | null;
  attendanceContribution: string | null;
}

function buttonLabel(entry: CommitteePodiumEntry) {
  if (entry.rankingMetric === "COMBINED") {
    return t("T-3556", { comité: entry.name, puesto: entry.rank, puntaje: entry.score });
  }
  return t("T-2603", { comité: entry.name, puesto: entry.rank, porcentaje: entry.score });
}

/** Lista de concepto y valor; un valor que la foto no guardó sale con T-3574. */
function Breakdown({ rows }: { rows: [label: string, value: string | number | null][] }) {
  return (
    <dl className={styles.breakdown}>
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value ?? t("T-3574")}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function EntryBreakdown({ entry, id }: { entry: CommitteePodiumEntry; id: string }) {
  const [rawLabel, adjustmentLabel, scoreLabel, occasionsLabel] = tList("T-2608");
  if (entry.rankingMetric === "ATTENDANCE") {
    return (
      <Breakdown
        rows={[
          [rawLabel, entry.rawScore],
          [adjustmentLabel, entry.adjustment],
          [scoreLabel, entry.score],
          [occasionsLabel, entry.occasions],
        ]}
      />
    );
  }
  return (
    <>
      <div className={styles.dimensions}>
        <section aria-labelledby={`${id}-gh-title`}>
          <h5 id={`${id}-gh-title`}>{t("T-3568")}</h5>
          <Breakdown
            rows={[
              [t("T-3559"), entry.ghAverage],
              [t("T-3560"), entry.activeMembers],
              [t("T-3561"), entry.ghTotal],
              [t("T-3563"), entry.ghNormalized],
              [t("T-3564"), entry.ghContribution],
            ]}
          />
        </section>
        <section aria-labelledby={`${id}-attendance-title`}>
          <h5 id={`${id}-attendance-title`}>{t("T-3569")}</h5>
          <Breakdown
            rows={[
              [t("T-3562"), entry.attendanceScore],
              [rawLabel, entry.rawScore],
              [adjustmentLabel, entry.adjustment],
              [occasionsLabel, entry.occasions],
              [t("T-3563"), entry.attendanceNormalized],
              [t("T-3564"), entry.attendanceContribution],
            ]}
          />
        </section>
      </div>
      <dl className={styles.total}>
        <dt>{t("T-3557")}</dt>
        <dd>{t("T-3565", { n: entry.score })}</dd>
      </dl>
    </>
  );
}

type TriggerProps = (entry: CommitteePodiumEntry) => ButtonHTMLAttributes<HTMLButtonElement>;

function PodiumStep({
  rank,
  entries,
  triggerProps,
}: {
  rank: number;
  entries: CommitteePodiumEntry[];
  triggerProps: TriggerProps;
}) {
  return (
    <fieldset className={styles.podiumGroup} data-rank={rank} aria-label={t("T-2604", { n: rank })}>
      <div className={styles.winners}>
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={styles.winner}
            {...triggerProps(entry)}
            aria-label={buttonLabel(entry)}
          >
            <span className={styles.winnerName}>{entry.name}</span>
            <span className={styles.winnerScore}>{entry.score}</span>
            <span className={styles.winnerHint}>{t("T-2602")}</span>
          </button>
        ))}
        {entries.length > 1 && <span className={styles.tie}>{t("T-2605")}</span>}
      </div>
      <div className={styles.step} aria-hidden="true">
        {rank}
      </div>
    </fieldset>
  );
}

/** Del cuarto puesto en adelante. */
function RankingList({
  entries,
  combined,
  triggerProps,
}: {
  entries: CommitteePodiumEntry[];
  combined: boolean;
  triggerProps: TriggerProps;
}) {
  return (
    <>
      <div className={styles.listHeading} aria-hidden="true">
        <span>{t("T-2611")}</span>
        <span>{combined ? t("T-3557") : tList("T-2608")[2]}</span>
      </div>
      <ol className={styles.list} start={entries[0]?.rank} aria-label={t("T-2611")}>
        {entries.map((entry) => (
          <li key={entry.id} value={entry.rank}>
            <button
              type="button"
              className={styles.listButton}
              aria-label={buttonLabel(entry)}
              {...triggerProps(entry)}
            >
              <span className={styles.listRank}>{entry.rank}</span>
              <span className={styles.listName}>{entry.name}</span>
              <span className={styles.listScore}>{entry.score}</span>
              <span className={styles.listHint}>{t("T-2602")}</span>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

const HELP = {
  combined: ["T-3566", "T-3567", "T-3570", "T-3571"],
  attendance: ["T-3572", "T-2613", "T-2614"],
} as const;

export function CommitteePodium({ entries }: { entries: CommitteePodiumEntry[] }) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = entries.find((entry) => entry.id === selectedId);
  const combined = entries[0]?.rankingMetric === "COMBINED";
  const groups = [1, 2, 3]
    .map((rank) => ({ rank, entries: entries.filter((entry) => entry.rank === rank) }))
    .filter((group) => group.entries.length > 0);
  const remaining = entries.filter((entry) => entry.rank > 3);

  useEffect(() => {
    if (selectedId) {
      detailRef.current?.focus({ preventScroll: true });
      detailRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [selectedId]);

  /** Lo que lleva cada botón que abre el detalle de un comité. */
  const triggerProps = (entry: CommitteePodiumEntry) => ({
    "aria-expanded": selectedId === entry.id,
    "aria-controls": `${id}-detail`,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      triggerRef.current = event.currentTarget;
      setSelectedId((current) => (current === entry.id ? null : entry.id));
    },
  });

  return (
    <section className={styles.root} aria-labelledby={`${id}-title`}>
      <header className={styles.header}>
        <h3 id={`${id}-title`}>{t("T-2600")}</h3>
      </header>
      <div className={styles.stage}>
        <p className={styles.measure}>{t(combined ? "T-3555" : "T-2601")}</p>
        {combined && <p className={styles.weights}>{t("T-3558")}</p>}
        <div className={styles.podium} data-single={groups.length === 1}>
          {groups.map((group) => (
            <PodiumStep key={group.rank} {...group} triggerProps={triggerProps} />
          ))}
        </div>
      </div>
      <div className={styles.body}>
        <section
          className={styles.detail}
          id={`${id}-detail`}
          aria-labelledby={`${id}-detail-title`}
          hidden={!selected}
        >
          <div className={styles.detailHeader}>
            <h4 id={`${id}-detail-title`} ref={detailRef} tabIndex={-1}>
              {selected && t("T-2606", { comité: selected.name, puesto: selected.rank })}
            </h4>
            <button
              type="button"
              className={styles.close}
              onClick={() => {
                setSelectedId(null);
                triggerRef.current?.focus();
              }}
            >
              {t("T-2607")}
            </button>
          </div>
          {selected && <EntryBreakdown entry={selected} id={id} />}
          <p className={styles.note}>{t("T-2610")}</p>
        </section>
        {remaining.length > 0 && (
          <RankingList entries={remaining} combined={combined} triggerProps={triggerProps} />
        )}
        <details className={styles.help}>
          <summary>{t("T-2612")}</summary>
          {HELP[combined ? "combined" : "attendance"].map((code) => (
            <p key={code}>{t(code)}</p>
          ))}
        </details>
      </div>
    </section>
  );
}
