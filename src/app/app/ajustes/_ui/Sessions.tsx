import { deviceName } from "@/app/_lib/device-name";
import type { listSessionsFor } from "@/modules/identity";
import { SessionsPanel } from "@/modules/identity/components/SessionsPanel";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { PasswordForm } from "../PasswordForm";
import { SettingsTable } from "./SettingsTable";

export function Sessions({
  title,
  sessions,
  currentId,
  hasPassword,
}: {
  title: string;
  sessions: Awaited<ReturnType<typeof listSessionsFor>>;
  currentId: string;
  hasPassword: boolean;
}) {
  const deviceColumn = t("T-234");
  const lastUseColumn = t("T-233");
  const thisDevice = t("T-232");
  return (
    <>
      <PasswordForm
        hasPassword={hasPassword}
        labels={{
          title: hasPassword ? t("T-2113") : t("T-2112"),
          currentLabel: t("T-2114"),
          passwordLabel: t("T-2103"),
          confirmationLabel: t("T-2104"),
          hint: t("T-2105"),
          submit: t("T-253"),
        }}
      />
      <SessionsPanel
        buttonLabel={t("T-137")}
        doneMessage={t("T-235")}
        disabled={sessions.length < 2}
      />
      <SettingsTable
        caption={title}
        columns={[deviceColumn, lastUseColumn]}
        actionColumn={thisDevice}
      >
        {sessions.map((item) => (
          <tr key={item.id} className="border-t border-borde">
            <td data-label={deviceColumn} className="px-4 py-3 font-semibold">
              {deviceName(item.userAgent, deviceColumn)}
            </td>
            <td data-label={lastUseColumn} className="px-4 py-3">
              {formatDateTime(item.lastSeenAt)}
            </td>
            <td className="px-4 py-3 text-right">
              {item.id === currentId ? (
                <Insignia background="amarillo">{thisDevice}</Insignia>
              ) : null}
            </td>
          </tr>
        ))}
      </SettingsTable>
    </>
  );
}
