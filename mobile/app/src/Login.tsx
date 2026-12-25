import { type ComponentRef, useRef, useState } from "react";
import { Switch, TextInput, View } from "react-native";
import { AccessLayout } from "./AccessLayout";
import { login } from "./api";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

export function Login({
  onSignedIn,
  acceptLink,
}: {
  onSignedIn: () => Promise<void>;
  acceptLink: (url: string) => boolean;
}) {
  const c = useColors();
  const nextField = useRef<ComponentRef<typeof TextInput>>(null);
  const [mode, setMode] = useState<"password" | "requestCode" | "code">("password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [link, setLink] = useState("");
  const enterLink = () => {
    if (!acceptLink(link.trim())) setError(t("T-2107"));
    else {
      setLink("");
      setShowLink(false);
      setError(null);
    }
  };
  const inputStyle = {
    fontFamily: "Jakarta",
    fontSize: 16,
    color: c.body,
    backgroundColor: c.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 14,
    minHeight: 50,
  };
  function change(next: typeof mode) {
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
      setError(e instanceof Error ? e.message : t("T-033"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccessLayout
      phoneLogo
      title={t(mode === "code" ? "T-045" : "T-040")}
      description={t(mode === "password" ? "T-2093" : "T-041")}
      context={mode === "password" ? t("T-2098") : t("T-2100")}
    >
      {!isTabletDevice && mode !== "password" && <Label kind="secondary">{t("T-2100")}</Label>}
      {mode !== "code" && (
        <View style={{ gap: 6 }}>
          <Label kind="card">{t("T-042")}</Label>
          <TextInput
            testID="login-email"
            accessibilityLabel={t("T-042")}
            value={email}
            onChangeText={setEmail}
            style={inputStyle}
            keyboardType="email-address"
            autoComplete="email"
            autoCorrect={false}
            autoCapitalize="none"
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
        <View style={{ gap: 6 }}>
          <Label kind="card">{t(mode === "code" ? "T-238" : "T-2094")}</Label>
          <TextInput
            key={mode}
            ref={nextField}
            testID="login-secret"
            accessibilityLabel={t(mode === "code" ? "T-238" : "T-2094")}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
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
      )}
      {mode !== "requestCode" && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Switch
            accessibilityLabel={t("T-047")}
            value={remember}
            disabled={busy}
            onValueChange={setRemember}
          />
          <Label style={{ flexShrink: 1 }}>{t("T-047")}</Label>
        </View>
      )}
      <ErrorText text={error} />
      <Button
        label={t(mode === "requestCode" ? "T-043" : "T-046")}
        disabled={
          !email.trim() ||
          (mode === "password" && !secret) ||
          (mode === "code" && !/^\d{6}$/.test(secret))
        }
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
        {showLink ? (
          <View style={{ gap: 6 }}>
            <Label kind="card">{t("T-5223")}</Label>
            <TextInput
              testID="access-link"
              accessibilityLabel={t("T-5223")}
              autoCapitalize="none"
              autoCorrect={false}
              value={link}
              onChangeText={setLink}
              keyboardType="url"
              style={inputStyle}
              onSubmitEditing={enterLink}
            />
            <Button secondary disabled={!link.trim()} label={t("T-046")} onPress={enterLink} />
          </View>
        ) : (
          <Button secondary disabled={busy} label={t("T-5223")} onPress={() => setShowLink(true)} />
        )}
      </View>
    </AccessLayout>
  );
}
