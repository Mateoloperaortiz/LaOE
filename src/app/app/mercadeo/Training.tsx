import type { communicationsTrainingFor } from "@/modules/comms";
import { t, tList } from "@/shared/copy";
import { bogotaHourToUtc, formatDate } from "@/shared/lib/dates";
import { addDays } from "@/shared/lib/dates-pure";
import { recordTrainingAction } from "./actions";

type TrainingData = NonNullable<Awaited<ReturnType<typeof communicationsTrainingFor>>>;
const localDate = (day: string) => formatDate(bogotaHourToUtc(day, 12));

export function Training({
  data,
  focus,
  saved,
}: {
  data: TrainingData;
  focus: string;
  saved: boolean;
}) {
  const topics = tList("T-5863").map((label, i) => ({ label, number: i + 1 }));
  const [add, topic, when, record, complete] = tList("T-5865");
  const [meetings, date, agreement, save, next, empty] = tList("T-5866");
  const [committee, macro, ccm] = tList("T-5871");
  return (
    <section className="grid min-w-0 gap-3" aria-labelledby="training-title" id="formacion">
      <h2 id="training-title" className="titulo-seccion">
        {t("T-5860")} · {data.year}
      </h2>
      <p>{data.manages ? t("T-5861") : t("T-5862")}</p>
      {saved && <output className="font-semibold">{t("T-5867")}</output>}
      {!data.participants.length && <p>{t("T-5870")}</p>}
      <div className="divide-y divide-borde rounded-tarjeta bg-superficie px-4 sombra-flota">
        {data.participants.map((person) => {
          const last = person.meetings[0];
          const remaining = topics.filter(
            (opt) => !person.completed.some((entry) => entry.workshop === opt.number),
          );
          return (
            <details
              id={`formacion-${person.id}`}
              key={person.id}
              name="marketing-participant"
              open={!data.manages || person.id === focus}
            >
              <summary className="cursor-pointer py-4 text-titulo">
                <strong>{person.name}</strong>
                <span className="block text-secundario text-tinta-secundaria">
                  {[person.committee && committee, person.macro && macro, person.ccm && ccm]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  · {remaining.length ? t("T-5864", { n: person.completed.length }) : complete}
                </span>
              </summary>
              <div className="grid gap-4 pb-5">
                {person.completed.length > 0 && (
                  <ul className="grid gap-1">
                    {person.completed.map((row) => (
                      <li key={row.workshop}>
                        {topics.find((item) => item.number === row.workshop)?.label} ·{" "}
                        <time dateTime={row.day}>{localDate(row.day)}</time>
                      </li>
                    ))}
                  </ul>
                )}
                {data.manages && remaining.length > 0 && (
                  <form
                    action={recordTrainingAction}
                    className="grid min-w-0 gap-3 rounded-control bg-relleno p-3"
                  >
                    <h3 className="font-semibold">{add}</h3>
                    <input type="hidden" name="person" value={person.id} />
                    <input type="hidden" name="kind" value="workshop" />
                    <label className="grid min-w-0 gap-1">
                      {topic}
                      <select name="workshop" className="campo w-full min-w-0" required>
                        {remaining.map((row) => (
                          <option key={row.number} value={row.number}>
                            {row.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid min-w-0 gap-1">
                      {when}
                      <input
                        type="date"
                        className="campo w-full min-w-0"
                        name="day"
                        min={`${data.year}-01-01`}
                        max={data.today}
                        required
                      />
                    </label>
                    <button type="submit" className="boton-primario justify-self-start">
                      {record}
                    </button>
                  </form>
                )}
                {person.macro && (
                  <>
                    <h3 className="font-semibold">{meetings}</h3>
                    {last ? (
                      <p>
                        {next} · {localDate(addDays(last.day, 14))}
                      </p>
                    ) : (
                      <p>{empty}</p>
                    )}
                    <ul className="grid gap-2">
                      {person.meetings.map((row) => (
                        <li key={row.day} className="grid gap-1">
                          <time dateTime={row.day} className="font-semibold">
                            {localDate(row.day)}
                          </time>
                          <p className="whitespace-pre-wrap wrap-anywhere">{row.agreement}</p>
                        </li>
                      ))}
                    </ul>
                    {data.manages && (
                      <form action={recordTrainingAction} className="grid min-w-0 gap-3">
                        <input type="hidden" name="person" value={person.id} />
                        <input type="hidden" name="kind" value="meeting" />
                        <label className="grid min-w-0 gap-1">
                          {date}
                          <input
                            type="date"
                            name="day"
                            className="campo w-full min-w-0"
                            min={data.startsOn}
                            max={data.today}
                            required
                          />
                        </label>
                        <label className="grid gap-1">
                          {agreement}
                          <textarea
                            className="campo w-full"
                            name="agreement"
                            rows={3}
                            maxLength={1200}
                            required
                            aria-describedby={`privacy-${person.id}`}
                          />
                        </label>
                        <p
                          id={`privacy-${person.id}`}
                          className="text-secundario text-tinta-secundaria"
                        >
                          {t("T-5872")}
                        </p>
                        <button className="boton-secundario justify-self-start" type="submit">
                          {save}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
