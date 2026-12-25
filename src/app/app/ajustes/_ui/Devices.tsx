import { deviceName } from "@/app/_lib/device-name";
import type { listSubscriptionsFor } from "@/modules/comms";
import { DeviceMark } from "@/modules/comms/components/DeviceMark";
import { t, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { removeDeviceAction } from "../actions";
import { SettingsFormBody } from "../SettingsFormBody";
import { SettingsTable } from "./SettingsTable";

export type Device = Awaited<ReturnType<typeof listSubscriptionsFor>>[number];

export function Devices({ devices }: { devices: Device[] }) {
  if (devices.length === 0) {
    return <p className="max-w-prose text-tinta-suave">{t("T-1075")}</p>;
  }
  const columns = tList("T-1076");
  const [deviceColumn, sinceColumn, lastUseColumn] = columns;
  return (
    <SettingsTable caption={t("T-1074")} columns={columns} actionColumn={t("T-1077")}>
      {devices.map((device) => (
        <tr key={device.id} className="border-t border-borde">
          <td data-label={deviceColumn} className="px-4 py-3 font-semibold">
            <span className="flex flex-wrap items-center gap-2">
              {deviceName(device.userAgent, deviceColumn)}
              <DeviceMark endpoint={device.endpoint} label={t("T-1078")} />
            </span>
          </td>
          <td data-label={sinceColumn} className="px-4 py-3">
            {formatDate(device.createdAt)}
          </td>
          <td data-label={lastUseColumn} className="px-4 py-3">
            {formatDateTime(device.lastSeenAt)}
          </td>
          <td className="px-4 py-3 text-right">
            <ActionForm action={removeDeviceAction}>
              <SettingsFormBody>
                <input type="hidden" name="id" value={device.id} />
                <button type="submit" className="boton-secundario text-sm">
                  {t("T-1077")}
                </button>
              </SettingsFormBody>
            </ActionForm>
          </td>
        </tr>
      ))}
    </SettingsTable>
  );
}
