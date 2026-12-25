import type { AvailabilityPanelData } from "@/shared/lib/mobile-logistics";
import { t } from "../copy";
import { Button, Label } from "../theme";
import {
  type AvailabilityProps,
  clock,
  confirmAction,
  DayChoice,
  Step,
} from "./availabilityControls";

type Comparison = NonNullable<AvailabilityPanelData["comparison"]>;
const names = (members: Comparison["members"]) => members.map((m) => m.name).join(" · ");

function InspectedSlot({
  comparison,
  days,
  slot,
}: {
  comparison: Comparison;
  days: readonly string[];
  slot: number;
}) {
  return (
    <>
      <Label kind="card">
        {days[Math.floor(slot / 48)]} · {clock((slot % 48) * 30)}
      </Label>
      <Label>{t("T-4618", { n: comparison.counts[slot] ?? 0, total: comparison.total })}</Label>
      <Label>
        {names(comparison.members.filter((m) => m.slots?.includes(slot))) || t("T-4647")}
      </Label>
    </>
  );
}

function GroupSelection({
  comparison,
  data,
  state: { inspected },
}: AvailabilityProps & { comparison: Comparison }) {
  const unanswered = comparison.members.filter((m) => m.slots === null);
  return (
    <>
      {inspected === null ? (
        <Label>{t("T-4646")}</Label>
      ) : (
        <InspectedSlot comparison={comparison} days={data.days} slot={inspected} />
      )}
      {!comparison.counts.some((n) => n > 0 && n === comparison.total) && (
        <Label>{t("T-4664")}</Label>
      )}
      {unanswered.length > 0 && (
        <Label>
          {t("T-4648")} · {names(unanswered)}
        </Label>
      )}
    </>
  );
}

function RangeEditor({ data, state }: AvailabilityProps) {
  const { start, setStart, end, setEnd, changeRange } = state.own;
  return (
    <>
      {state.showAll && <DayChoice data={data} state={state} />}
      <Step
        label={t("T-4632")}
        value={start}
        set={setStart}
        min={data.startMinute}
        max={end - 30}
      />
      <Step label={t("T-4633")} value={end} set={setEnd} min={start + 30} max={data.endMinute} />
      <Button secondary label={t("T-4657")} onPress={() => changeRange("add")} />
      <Button secondary label={t("T-4658")} onPress={() => changeRange("delete")} />
    </>
  );
}

function OwnSelection({ data, state }: AvailabilityProps) {
  const { own, busy } = state;
  return (
    <>
      <Label>{t("T-4675", { n: own.slots.size })}</Label>
      {own.dirty && <Label>{t("T-4624")}</Label>}
      {data.closed ? (
        <Label>{t("T-4637")}</Label>
      ) : (
        <>
          <Button secondary label={t("T-4655")} onPress={own.toggleBulk} />
          {own.bulk && <RangeEditor data={data} state={state} />}
          <Button
            label={t("T-4606")}
            onPress={() => own.save("availability.save")}
            disabled={busy}
          />
        </>
      )}
      {data.revision !== "0" && (
        <Button
          secondary
          label={t("T-4642")}
          disabled={busy}
          onPress={() =>
            confirmAction(t("T-4665"), t("T-4642"), () => own.save("availability.withdraw"))
          }
        />
      )}
    </>
  );
}

export function AvailabilitySelection({ data, state }: AvailabilityProps) {
  return state.comparison ? (
    <GroupSelection comparison={state.comparison} data={data} state={state} />
  ) : (
    <OwnSelection data={data} state={state} />
  );
}
