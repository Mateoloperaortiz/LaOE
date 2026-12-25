import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, TextInput } from "react-native";
import { AccessLayout } from "./AccessLayout";
import { activateGrant, type Grant, inspectGrant } from "./api";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

export function Activation({
  token,
  onSignedIn,
  onCancel,
}: {
  token: string;
  onSignedIn: () => Promise<void>;
  onCancel: () => void;
}) {
  const c = useColors();
  const nextField = useRef<ComponentRef<typeof TextInput>>(null);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consumed, setConsumed] = useState(false);
  const activeInspection = useRef<AbortController | undefined>(undefined);
  const inspect = useCallback(() => {
    activeInspection.current?.abort();
    const controller = new AbortController();
    activeInspection.current = controller;
    setLoading(true);
    setError(null);
    inspectGrant(token, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setGrant(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : t("T-033"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, [token]);
  useEffect(() => {
    inspect();
    return () => activeInspection.current?.abort();
  }, [inspect]);
  async function submit() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (!consumed) {
        if (password !== confirmation) {
          setError(t("T-2109"));
          return;
        }
        await activateGrant(token, password, confirmation);
        setConsumed(true);
        setPassword("");
        setConfirmation("");
      }
      await onSignedIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("T-033"));
    } finally {
      setSaving(false);
    }
  }
  const fieldStyle = {
    fontFamily: "Jakarta",
    fontSize: 16,
    color: c.body,
    backgroundColor: c.surface,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 14,
  };
  return (
    <AccessLayout
      title={t("T-2101")}
      description={isTabletDevice && grant ? t("T-2102", { nombre: grant.name }) : undefined}
      context={grant?.kind === "ACTIVATION" ? t("T-2134") : undefined}
    >
      {loading && <ActivityIndicator color={c.action} />}
      {grant && (
        <>
          {!isTabletDevice && <Label>{t("T-2102", { nombre: grant.name })}</Label>}
          {!isTabletDevice && grant.kind === "ACTIVATION" && <Label>{t("T-2134")}</Label>}
          <Label kind="secondary">{t("T-2111")}</Label>
          {!consumed && (
            <>
              <Label kind="card">{t("T-2103")}</Label>
              <TextInput
                testID="activate-password"
                returnKeyType={isTabletDevice ? "next" : undefined}
                onSubmitEditing={isTabletDevice ? () => nextField.current?.focus() : undefined}
                accessibilityLabel={t("T-2103")}
                autoComplete="new-password"
                secureTextEntry
                autoCorrect={false}
                autoCapitalize="none"
                style={fieldStyle}
                value={password}
                onChangeText={setPassword}
                editable={!saving}
              />
              <Label kind="secondary">{t("T-2105")}</Label>
              <Label kind="card">{t("T-2104")}</Label>
              <TextInput
                testID="activate-confirmation"
                ref={nextField}
                accessibilityLabel={t("T-2104")}
                autoComplete="new-password"
                secureTextEntry
                autoCorrect={false}
                autoCapitalize="none"
                style={fieldStyle}
                value={confirmation}
                onChangeText={setConfirmation}
                editable={!saving}
                onSubmitEditing={submit}
              />
            </>
          )}
        </>
      )}
      <ErrorText text={error} />
      {grant ? (
        <Button
          label={t(consumed ? "T-245" : "T-2106")}
          busy={saving}
          disabled={!consumed && (!password || !confirmation)}
          onPress={submit}
        />
      ) : (
        error && <Button label={t("T-245")} onPress={inspect} />
      )}
      <Button secondary disabled={saving || consumed} label={t("T-254")} onPress={onCancel} />
    </AccessLayout>
  );
}
