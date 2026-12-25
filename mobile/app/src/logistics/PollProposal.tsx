import { DateTimeField, Field } from "../controls";
import { t } from "../copy";
import { Button, Card, Label } from "../theme";
import { type AvailabilityProps, confirmAction, Step } from "./availabilityControls";

function PollForm({ data, state: { poll, busy } }: AvailabilityProps) {
  const { title, date, dates, from, until } = poll;
  const unusable =
    dates.includes(date) ||
    dates.length >= 14 ||
    date < data.today ||
    (!!data.endsOn && date > data.endsOn);
  return (
    <>
      <Field label={t("T-4627")} value={title} change={poll.setTitle} limit={120} />
      <Label>{t("T-4629")}</Label>
      <DateTimeField
        label={t("T-4628")}
        value={date}
        min={data.today}
        max={data.endsOn ?? undefined}
        change={poll.setDate}
      />
      <Button secondary label={t("T-4630")} disabled={unusable} onPress={poll.addDate} />
      {dates.map((d) => (
        <Button
          key={d}
          secondary
          label={t("T-4631", { fecha: d })}
          onPress={() => poll.removeDate(d)}
        />
      ))}
      <Step label={t("T-4632")} value={from} set={poll.setFrom} min={0} max={until - 30} />
      <Step label={t("T-4633")} value={until} set={poll.setUntil} min={from + 30} max={1440} />
      <Button
        label={t("T-4634")}
        disabled={busy || title.trim().length < 2 || !dates.length}
        onPress={poll.create}
      />
    </>
  );
}

function NewPoll({ data, state }: AvailabilityProps) {
  if (!data.canCreate) return <Label>{t("T-4660")}</Label>;
  return (
    <Card>
      <Button secondary label={t("T-4626")} onPress={state.poll.toggle} />
      {state.poll.visible && <PollForm data={data} state={state} />}
    </Card>
  );
}

/** Cerrar el sondeo abierto, o proponer uno al grupo que se está mirando. */
export function PollProposal({ data, state }: AvailabilityProps) {
  return (
    <>
      {data.canClose && !data.closed && (
        <Button
          secondary
          label={t("T-4638")}
          disabled={state.busy}
          onPress={() => confirmAction(t("T-4666"), t("T-4638"), state.closePoll)}
        />
      )}
      {data.group && !data.pollId && <NewPoll data={data} state={state} />}
    </>
  );
}
