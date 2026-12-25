import type { communicationsTrainingFor } from "@/modules/comms";
import { t, tList } from "@/shared/copy";
import { bogotaHourToUtc, formatDate } from "@/shared/lib/dates";
import { addDays } from "@/shared/lib/dates-pure";
import { recordTrainingAction } from "./actions";

const [addWorkshop, topicLabel, workshopDay, saveWorkshop, complete] = tList("T-5865");
const [meetings, meetingDay, agreement, saveMeeting, nextMeeting, noMeetings] = tList("T-5866");

type TrainingData = NonNullable<Awaited<ReturnType<typeof communicationsTrainingFor>>>;
const localDate = (day: string) => formatDate(bogotaHourToUtc(day, 12));

type Participant = TrainingData["participants"][number];
type Topic = { label: string; number: number };

function WorkshopForm({
  data,
  personId,
  topics,
}: {
  data: TrainingData;
  personId: string;
  topics: Topic[];
}) {
  return (
    <form
      action={recordTrainingAction}
      className="grid min-w-0 gap-3 rounded-control bg-relleno p-3"
    >
      <h3 className="font-semibold">{addWorkshop}</h3>
      <input type="hidden" name="person" value={personId} />
      <input type="hidden" name="kind" value="workshop" />
      <label className="grid min-w-0 gap-1">
        {topicLabel}
        <select name="workshop" className="campo w-full min-w-0" required>
          {topics.map((row) => (
            <option key={row.number} value={row.number}>
              {row.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1">
        {workshopDay}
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
        {saveWorkshop}
      </button>
    </form>
  );
}

function MeetingForm({ data, personId }: { data: TrainingData; personId: string }) {
  return (
    <form action={recordTrainingAction} className="grid min-w-0 gap-3">
      <input type="hidden" name="person" value={personId} />
      <input type="hidden" name="kind" value="meeting" />
      <label className="grid min-w-0 gap-1">
        {meetingDay}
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
          aria-describedby={`privacy-${personId}`}
        />
      </label>
      <p id={`privacy-${personId}`} className="text-secundario text-tinta-secundaria">
        {t("T-5872")}
      </p>
      <button className="boton-secundario justify-self-start" type="submit">
        {saveMeeting}
      </button>
    </form>
  );
}

function Meetings({ data, person }: { data: TrainingData; person: Participant }) {
  const last = person.meetings[0];
  return (
    <>
      <h3 className="font-semibold">{meetings}</h3>
      {last ? (
        <p>
          {nextMeeting} · {localDate(addDays(last.day, 14))}
        </p>
      ) : (
        <p>{noMeetings}</p>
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
      {data.manages && <MeetingForm data={data} personId={person.id} />}
    </>
  );
}

function ParticipantDetails({
  data,
  person,
  focused,
}: {
  data: TrainingData;
  person: Participant;
  focused: boolean;
}) {
  const [committee, macro, ccm] = tList("T-5871");
  const topics = tList("T-5863").map((label, i) => ({ label, number: i + 1 }));
  const remaining = topics.filter(
    (topic) => !person.completed.some((entry) => entry.workshop === topic.number),
  );
  return (
    <details
      id={`formacion-${person.id}`}
      name="marketing-participant"
      open={!data.manages || focused}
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
          <WorkshopForm data={data} personId={person.id} topics={remaining} />
        )}
        {person.macro && <Meetings data={data} person={person} />}
      </div>
    </details>
  );
}

export function Training({
  data,
  focus,
  saved,
}: {
  data: TrainingData;
  focus: string;
  saved: boolean;
}) {
  return (
    <section className="grid min-w-0 gap-3" aria-labelledby="training-title" id="formacion">
      <h2 id="training-title" className="titulo-seccion">
        {t("T-5860")} · {data.year}
      </h2>
      <p>{data.manages ? t("T-5861") : t("T-5862")}</p>
      {saved && <output className="font-semibold">{t("T-5867")}</output>}
      {!data.participants.length && <p>{t("T-5870")}</p>}
      <div className="divide-y divide-borde rounded-tarjeta bg-superficie px-4 sombra-flota">
        {data.participants.map((person) => (
          <ParticipantDetails
            key={person.id}
            data={data}
            person={person}
            focused={person.id === focus}
          />
        ))}
      </div>
    </section>
  );
}
