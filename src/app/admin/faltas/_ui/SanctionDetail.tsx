import type { listSanctionsOfTerm } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { DetailPanel } from "@/shared/ui/DetailPanel";
import { Field, TextArea } from "@/shared/ui/Field";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { Fact, FactList } from "../../_kit/facts";
import { revokeGhSanctionAction } from "../actions";

type Sanction = Awaited<ReturnType<typeof listSanctionsOfTerm>>[number];

const TONE = {
  LIVE: "error",
  EXPIRED: "neutral",
  REVOKED: "neutral",
  PENDING: "warning",
  REJECTED: "neutral",
} as const;

export function StateBadge({ sanction }: { sanction: Sanction }) {
  return (
    <Badge tone={TONE[sanction.state]} className="whitespace-nowrap">
      {sanction.stateLabel}
    </Badge>
  );
}

/** La falta con su decisión; la que está viva se anula con motivo. */
export function SanctionDetail({
  sanction,
  canRevoke,
}: {
  sanction: Sanction;
  canRevoke: boolean;
}) {
  const [, cause, reference, occurredOn, , committee] = tList("T-5096");
  const note = sanction.revokeReason ?? sanction.decisionNote;
  return (
    <DetailPanel
      title={sanction.personName}
      eyebrow={sanction.kindLabel}
      closeHref="/admin/faltas"
      closeLabel={tList("T-5098")[3]}
    >
      <FactList>
        <Fact label={occurredOn}>{formatDay(sanction.occurredOn)}</Fact>
        <Fact label={committee}>{sanction.committeeName ?? "—"}</Fact>
        {sanction.reference ? <Fact label={reference}>{sanction.reference}</Fact> : null}
        <Fact label={tList("T-5101")[4]}>
          <StateBadge sanction={sanction} />
        </Fact>
      </FactList>
      <p className="text-sm">
        <span className="text-tinta-secundaria">{cause}: </span>
        {sanction.cause}
      </p>
      {note ? <p className="text-sm text-tinta-secundaria">{note}</p> : null}
      {canRevoke && sanction.state === "LIVE" ? (
        <form action={revokeGhSanctionAction} className="flex flex-col gap-3">
          <HiddenFields values={{ sanctionId: sanction.id, personId: sanction.personId }} />
          <Field id="falta-anular" label={t("T-2240")}>
            <TextArea id="falta-anular" name="reason" required minLength={2} rows={3} />
          </Field>
          <Button type="submit" variant="secondary" area="operation" className="self-start">
            {tList("T-2232")[1]}
          </Button>
        </form>
      ) : null}
    </DetailPanel>
  );
}
