import {
  getPreferences,
  listMessagesFor,
  type MessageView,
  type PreferencesView,
  subscriptionSummaryFor,
} from "@/modules/comms";
import { channelLabel, kindLabel, statusLabel } from "@/modules/comms/admin";
import { type Actor, getCarnetMetadata } from "@/modules/identity";
import type { Person360 } from "@/modules/people";
import { listPassesFor, type WalletPassRecord } from "@/modules/wallet";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { TableHead } from "../../../_kit/table";
import { IssueGrantPanel } from "../../IssueGrantPanel";
import { revokeCarnetAction } from "../actions";
import { personHref } from "./person";

export async function TabComunicaciones({ data, actor }: { data: Person360; actor: Actor }) {
  const personId = data.person.id;
  const [messages, preferences, subscriptions, passes, carnet] = await Promise.all([
    listMessagesFor(personId),
    getPreferences(personId),
    subscriptionSummaryFor(personId),
    listPassesFor(personId),
    getCarnetMetadata(personId),
  ]);
  const status = data.membership?.status;
  // Emiten ADMIN y BOARD, y nunca para sí mismos (ADR-051).
  const canIssue =
    (actor.isAdmin || actor.permissions.some((item) => item.code === "BOARD")) &&
    actor.personId !== personId;
  return (
    <div className="flex flex-col gap-6">
      <Preferences preferences={preferences} {...subscriptions} />
      <Wallet
        personId={personId}
        passes={passes}
        canRevoke={carnet !== null && (status === "ACTIVE" || status === "HONORARY")}
        canIssue={canIssue}
      />
      {messages.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1154")}</p>
      ) : (
        <Messages messages={messages} />
      )}
    </div>
  );
}

function Preferences({
  preferences,
  devices,
  lastSeenAt,
}: {
  preferences: PreferencesView;
  devices: number;
  lastSeenAt: Date | null;
}) {
  const [anuncios, puntos, recordatorios, correo, wordle] = tList("T-1080");
  const [sí, no] = tList("T-1058");
  const flags: Array<[string, boolean]> = [
    [anuncios, preferences.pushAnnouncements],
    [puntos, preferences.pushPoints],
    [recordatorios, preferences.pushReminders],
    [wordle, preferences.pushWordle],
    [t("T-3451"), preferences.pushGamerStreak],
    [correo, preferences.emailCampaigns],
  ];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="comunicaciones-preferencias">
      <h3 id="comunicaciones-preferencias" className="eyebrow text-xs">
        {t("T-1151")}
      </h3>
      <ul className="flex list-none flex-wrap gap-2 p-0">
        {flags.map(([label, on]) => (
          <li key={label}>
            <Insignia fondo={on ? "azul" : "sky"}>
              {label}: {on ? sí : no}
            </Insignia>
          </li>
        ))}
      </ul>
      <p className="text-sm text-tinta-suave">
        {devices > 0
          ? t("T-1152", { n: devices, fecha: lastSeenAt ? formatDateTime(lastSeenAt) : "" })
          : t("T-1153")}
      </p>
    </section>
  );
}

/** En qué va un pase de billetera: revocado, emitido o apenas pedido. */
function passLine(pass: WalletPassRecord): string {
  const plataforma = pass.platform === "APPLE" ? "Apple Wallet" : "Google Wallet";
  if (pass.revokedAt) {
    return t("T-1219", { plataforma, fecha: formatDateTime(pass.revokedAt) });
  }
  const issuedAt = pass.lastIssuedAt ?? pass.issuedAt;
  return issuedAt
    ? t("T-1210", { plataforma, fecha: formatDateTime(issuedAt) })
    : t("T-1217", { plataforma });
}

function Wallet({
  personId,
  passes,
  canRevoke,
  canIssue,
}: {
  personId: string;
  passes: WalletPassRecord[];
  canRevoke: boolean;
  canIssue: boolean;
}) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby="comunicaciones-carnet">
      <h3 id="comunicaciones-carnet" className="eyebrow text-xs">
        {t("T-1209")}
      </h3>
      {passes.length === 0 ? (
        <p className="text-sm text-tinta-suave">{t("T-1211")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0 text-sm">
          {passes.map((pass) => (
            <li key={pass.id}>{passLine(pass)}</li>
          ))}
        </ul>
      )}
      {canIssue ? (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-borde p-4">
          <h3 className="text-titulo-lg">{t("T-2119")}</h3>
          <IssueGrantPanel personId={personId} returnTo={personHref(personId, "comunicaciones")} />
        </div>
      ) : null}
      {canRevoke ? (
        <details className="rounded-xl border border-borde p-4">
          <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo">
            {t("T-1212")}
          </summary>
          <ActionForm action={revokeCarnetAction} className="mt-4 flex flex-col items-start gap-4">
            <AdminFormBody>
              <input type="hidden" name="personId" value={personId} />
              <input type="hidden" name="confirm" value="1" />
              <p className="max-w-prose text-sm">{t("T-1220")}</p>
              <AdminSubmitButton type="submit" className="boton-secundario text-sm">
                {t("T-1212")}
              </AdminSubmitButton>
            </AdminFormBody>
          </ActionForm>
        </details>
      ) : null}
    </section>
  );
}

function Messages({ messages }: { messages: MessageView[] }) {
  const columns = tList("T-1155");
  const [fecha, canal, tipo, asunto, estado] = columns;
  return (
    <section
      aria-label={t("T-1142")}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: región desplazable que debe poder recorrerse con teclado
      tabIndex={0}
      className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo"
    >
      <table className="admin-data-table w-full text-left text-sm">
        <TableHead columns={columns} />
        <tbody>
          {messages.map((item) => (
            <tr key={item.id} className="border-t border-borde">
              <td data-label={fecha} className="px-3 py-2">
                {formatDateTime(item.sentAt ?? item.createdAt)}
              </td>
              <td data-label={canal} className="px-3 py-2">
                {channelLabel(item.channel)}
              </td>
              <td data-label={tipo} className="px-3 py-2">
                {kindLabel(item.kind)}
              </td>
              <td data-label={asunto} className="px-3 py-2 font-semibold">
                {item.subject}
              </td>
              <td data-label={estado} className="px-3 py-2">
                <Insignia fondo={item.status === "SENT" ? "azul" : "naranja"}>
                  {statusLabel(item.status)}
                </Insignia>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
