import { useState } from "react";
import { View } from "react-native";
import { t } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { Button, ErrorText } from "../theme";
import { setLoanReminder, useLoanReminderEnabled } from "./loanReminders";
import { reminderTime } from "./returnSchedule";

export function LoanReminderButton({
  personId,
  id,
  endsAt,
}: {
  personId: string;
  id: string;
  endsAt: string;
}) {
  const enabled = useLoanReminderEnabled(personId, id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!enabled && reminderTime(endsAt) <= Date.now() && !error) return null;
  async function change() {
    if (busy || enabled === null) return;
    setBusy(true);
    setError(null);
    try {
      await setLoanReminder(personId, { id, endsAt }, !enabled);
    } catch (e) {
      const known = [t("T-5274"), t("T-5276")];
      setError(e instanceof Error && known.includes(e.message) ? e.message : t("T-5275"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View
      style={{ gap: 6, alignSelf: isTabletDevice ? "flex-start" : undefined, maxWidth: "100%" }}
    >
      <Button
        secondary
        label={t(enabled ? "T-5271" : "T-5270")}
        disabled={enabled === null}
        busy={busy}
        onPress={change}
      />
      <ErrorText text={error} />
    </View>
  );
}
