import type { ImagePickerAsset } from "expo-image-picker";
import { useRef, useState } from "react";
import { View } from "react-native";
import { type Command, errorMessage, uploadPhoto } from "../api";
import { CommandSheet } from "../CommandSheet";
import { t } from "../copy";
import { EvidenceField } from "../EvidenceField";
import { PhotoField } from "../Media";
import { hasAnswer, NativeField } from "../NativeField";
import { Button, ErrorText, Label } from "../theme";

export function CommandForm({
  command,
  context,
  onSubmit,
  onClose,
  busy,
  error,
}: {
  command: Command;
  context?: string;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, ImagePickerAsset>>({});
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploadingRef = useRef(false);
  const fields = command.fields ?? [];
  async function submit() {
    if (uploadingRef.current || evidenceBusy) return;
    uploadingRef.current = true;
    setUploading(true);
    setUploadError(null);
    try {
      const current = { ...values };
      for (const [name, asset] of Object.entries(photos)) current[name] = await uploadPhoto(asset);
      await onSubmit(current);
    } catch (err) {
      setUploadError(errorMessage(err));
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }
  return (
    <CommandSheet
      context={context}
      title={command.label}
      close={() => {
        if (!busy && !uploading && !evidenceBusy) onClose();
      }}
      actions={
        <>
          <Button
            label={command.label}
            busy={busy || uploading || evidenceBusy}
            disabled={fields.some(
              (f) =>
                f.required &&
                !photos[f.name] &&
                !hasAnswer(f, values[f.name] ?? command.values?.[f.name]),
            )}
            onPress={submit}
          />
          <Button
            secondary
            disabled={busy || uploading || evidenceBusy}
            label={t("T-254")}
            onPress={onClose}
          />
        </>
      }
    >
      {fields.map((f) => (
        <View key={f.name} style={{ gap: 8 }}>
          <Label kind="card">{f.label}</Label>
          {f.type === "photo" ? (
            <PhotoField
              asset={photos[f.name]}
              choose={(asset) => setPhotos((v) => ({ ...v, [f.name]: asset }))}
              disabled={busy || uploading}
            />
          ) : f.type === "evidence" ? (
            <EvidenceField
              challengeId={command.values?.challengeId ?? ""}
              value={values[f.name] ?? command.values?.[f.name] ?? "[]"}
              disabled={busy || uploading}
              onBusyChange={setEvidenceBusy}
              onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
            />
          ) : (
            <NativeField
              field={f}
              value={values[f.name] ?? command.values?.[f.name] ?? ""}
              disabled={busy || uploading}
              onChange={(value) => setValues((v) => ({ ...v, [f.name]: value }))}
            />
          )}
          {f.help && <Label kind="secondary">{f.help}</Label>}
        </View>
      ))}
      <ErrorText text={uploadError ?? error} />
    </CommandSheet>
  );
}
