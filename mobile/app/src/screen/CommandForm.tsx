import type { ImagePickerAsset } from "expo-image-picker";
import { useRef, useState } from "react";
import { View } from "react-native";
import { type Command, errorMessage } from "../api";
import { CommandSheet } from "../CommandSheet";
import { t } from "../copy";
import { EvidenceField } from "../EvidenceField";
import { uploadPhoto } from "../files";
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
  const sending = busy || uploading;
  const blocked = sending || evidenceBusy;
  const answerTo = (name: string) => values[name] ?? command.values?.[name];
  const change = (name: string, value: string) => setValues((v) => ({ ...v, [name]: value }));
  const missing = fields.some(
    (f) => f.required && !photos[f.name] && !hasAnswer(f, answerTo(f.name)),
  );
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
        if (!blocked) onClose();
      }}
      actions={
        <>
          <Button label={command.label} busy={blocked} disabled={missing} onPress={submit} />
          <Button secondary disabled={blocked} label={t("T-254")} onPress={onClose} />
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
              disabled={sending}
            />
          ) : f.type === "evidence" ? (
            <EvidenceField
              challengeId={command.values?.challengeId ?? ""}
              value={answerTo(f.name) ?? "[]"}
              disabled={sending}
              onBusyChange={setEvidenceBusy}
              onChange={(value) => change(f.name, value)}
            />
          ) : (
            <NativeField
              field={f}
              value={answerTo(f.name) ?? ""}
              disabled={sending}
              onChange={(value) => change(f.name, value)}
            />
          )}
          {f.help && <Label kind="secondary">{f.help}</Label>}
        </View>
      ))}
      <ErrorText text={uploadError ?? error} />
    </CommandSheet>
  );
}
