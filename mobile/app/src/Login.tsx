import { type ComponentRef, useRef, useState } from "react";
import { Switch, type TextInput, View } from "react-native";
import { AccessInput } from "./AccessInput";
import { AccessLayout } from "./AccessLayout";
import { errorMessage, login } from "./api";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

type Mode = "password" | "requestCode" | "code";
const texts: Record<Mode, { title: string; description: string; context: string; submit: string }> =
  {
    password: { title: "T-040", description: "T-2093", context: "T-2098", submit: "T-046" },
    requestCode: { title: "T-040", description: "T-041", context: "T-2100", submit: "T-043" },
    code: { title: "T-045", description: "T-041", context: "T-2100", submit: "T-046" },
  };

function canSubmit(mode: Mode, email: string, secret: string) {
  if (!email.trim()) return false;
  return mode === "requestCode" || (mode === "code" ? /^\d{6}$/.test(secret) : !!secret);
}

export function Login({
  onSignedIn,
  acceptLink,
}: {
  onSignedIn: () => Promise<void>;
  acceptLink: (url: string) => boolean;
}) {
  const c = useColors();
  const nextField = useRef<ComponentRef<typeof TextInput>>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = texts[mode];
  function change(next: Mode) {
    setMode(next);
    setSecret("");
    setError(null);
  }
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(mode, email.trim(), secret, remember);
      if (mode === "requestCode") change("code");
      else {
        setSecret("");
        await onSignedIn();
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccessLayout
      phoneLogo
      title={t(text.title)}
      description={t(text.description)}
      context={t(text.context)}
    >
      {!isTabletDevice && mode !== "password" && <Label kind="secondary">{t("T-2100")}</Label>}
      {mode !== "code" && (
        <View style={{ gap: 6 }}>
          <AccessInput
            label={t("T-042")}
            testID="login-email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoComplete="email"
            editable={!busy}
            returnKeyType={mode === "requestCode" ? "send" : "next"}
            onSubmitEditing={
              mode === "requestCode"
                ? submit
                : isTabletDevice
                  ? () => nextField.current?.focus()
                  : undefined
            }
          />
        </View>
      )}
      {mode !== "requestCode" && (
        <>
          <View style={{ gap: 6 }}>
            <AccessInput
              label={t(mode === "code" ? "T-238" : "T-2094")}
              key={mode}
              ref={nextField}
              testID="login-secret"
              value={secret}
              onChangeText={setSecret}
              editable={!busy}
              secureTextEntry={mode === "password"}
              keyboardType={mode === "code" ? "number-pad" : "default"}
              autoComplete={mode === "password" ? "current-password" : "one-time-code"}
              maxLength={mode === "code" ? 6 : undefined}
              onSubmitEditing={submit}
              returnKeyType="done"
            />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Switch
              accessibilityLabel={t("T-047")}
              value={remember}
              disabled={busy}
              onValueChange={setRemember}
            />
            <Label style={{ flexShrink: 1 }}>{t("T-047")}</Label>
          </View>
        </>
      )}
      <ErrorText text={error} />
      <Button
        label={t(text.submit)}
        disabled={!canSubmit(mode, email, secret)}
        onPress={submit}
        busy={busy}
      />
      <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 16, gap: 12 }}>
        {!isTabletDevice && mode === "password" && <Label kind="secondary">{t("T-2098")}</Label>}
        {mode === "code" && (
          <Button
            secondary
            disabled={busy}
            label={t("T-237")}
            onPress={() => change("requestCode")}
          />
        )}
        <Button
          secondary
          disabled={busy}
          label={t(mode === "password" ? "T-2099" : "T-2133")}
          onPress={() => change(mode === "password" ? "requestCode" : "password")}
        />
        <LinkEntry acceptLink={acceptLink} disabled={busy} setError={setError} />
      </View>
    </AccessLayout>
  );
}

/** Para quien recibió el enlace de acceso pero no pudo abrirlo en la app. */
function LinkEntry({
  acceptLink,
  disabled,
  setError,
}: {
  acceptLink: (url: string) => boolean;
  disabled: boolean;
  setError: (error: string | null) => void;
}) {
  const [shown, setShown] = useState(false);
  const [link, setLink] = useState("");
  function enter() {
    if (!acceptLink(link.trim())) return setError(t("T-2107"));
    setLink("");
    setShown(false);
    setError(null);
  }
  if (!shown)
    return (
      <Button secondary disabled={disabled} label={t("T-5223")} onPress={() => setShown(true)} />
    );
  return (
    <View style={{ gap: 6 }}>
      <AccessInput
        label={t("T-5223")}
        testID="access-link"
        value={link}
        onChangeText={setLink}
        keyboardType="url"
        onSubmitEditing={enter}
      />
      <Button secondary disabled={!link.trim()} label={t("T-046")} onPress={enter} />
    </View>
  );
}
