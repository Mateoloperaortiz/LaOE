import { type listRecipients, RECIPIENT_STATUSES, SKIP_REASONS } from "@/modules/comms";
import { BarraTitulo, Insignia } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";

const RECIPIENT_COLORS = {
  PENDING: "sky",
  SENT: "azul",
  FAILED: "naranja",
  SKIPPED: "paper",
} as const;

export function RecipientsSection({
  campaignId,
  recipients,
}: {
  campaignId: string;
  recipients: Awaited<ReturnType<typeof listRecipients>>;
}) {
  const [person, status, reason, sentAt] = tList("T-1134");
  const statuses = tLabels("T-1135", RECIPIENT_STATUSES);
  const reasons = tLabels("T-1136", SKIP_REASONS);
  return (
    <section aria-labelledby="destinatarios" className="flex flex-col gap-4">
      <BarraTitulo color="naranja" className="self-start">
        <span id="destinatarios">{t("T-1175")}</span>
      </BarraTitulo>
      {recipients.rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1138")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde">
          <table className="admin-data-table w-full text-left text-sm">
            <thead className="eyebrow bg-fondo-suave text-xs">
              <tr>
                {[person, status, reason, sentAt].map((column) => (
                  <th key={column} scope="col" className="px-3 py-2">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recipients.rows.map((row) => (
                <tr key={row.id} className="border-t border-borde">
                  <td data-label={person} className="px-3 py-2 font-semibold">
                    <Link href={`/admin/personas/${row.personId}`}>
                      {row.personName || row.email}
                    </Link>
                  </td>
                  <td data-label={status} className="px-3 py-2">
                    <Insignia fondo={RECIPIENT_COLORS[row.status]}>
                      {statuses[row.status] ?? row.status}
                    </Insignia>
                  </td>
                  <td data-label={reason} className="px-3 py-2">
                    {row.skipReason ? (reasons[row.skipReason] ?? row.skipReason) : ""}
                  </td>
                  <td data-label={sentAt} className="px-3 py-2">
                    {row.sentAt ? formatDateTime(row.sentAt) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {recipients.total > recipients.rows.length ? (
        <Link href={`/admin/mensajes?campaignId=${campaignId}`} className="self-start underline">
          {t("T-1041")}
        </Link>
      ) : null}
    </section>
  );
}
