import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, type TextInput } from "react-native";
import { AccessInput } from "./AccessInput";
import { AccessLayout } from "./AccessLayout";
import { activateGrant, errorMessage, type Grant, inspectGrant } from "./api";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label, useColors } from "./theme";

/** Comprueba el enlace antes de pedir la contraseña; `inspect` lo vuelve a intentar. */
function useGrant(token: string) {
  const [grant, setGrant] = useState<Grant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
        if (!controller.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, [token]);
  useEffect(() => {
    inspect();
    return () => activeInspection.current?.abort();
  }, [inspect]);
  return { grant, loading, error, setError, inspect };
}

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
  const { grant, loading, error, setError, inspect } = useGrant(token);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [consumed, setConsumed] = useState(false);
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
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }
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
              <AccessInput
                label={t("T-2103")}
                testID="activate-password"
                returnKeyType={isTabletDevice ? "next" : undefined}
                onSubmitEditing={isTabletDevice ? () => nextField.current?.focus() : undefined}
                autoComplete="new-password"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
                editable={!saving}
              />
              <Label kind="secondary">{t("T-2105")}</Label>
              <AccessInput
                label={t("T-2104")}
                testID="activate-confirmation"
                ref={nextField}
                autoComplete="new-password"
                secureTextEntry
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
