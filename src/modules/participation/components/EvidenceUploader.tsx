"use client";

import { useEffect, useId, useState } from "react";
import { type ClientCopyCode, t, tList } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { uploadToBucket } from "@/shared/ui/bucket-upload";
import { inputClass } from "@/shared/ui/field-class";
import { XIcon } from "@/shared/ui/icons/XIcon";
import type { SubmitDenial } from "../gamification-types";
import {
  type SubmissionProps,
  SubmissionStatus,
  useChallengeSubmission,
} from "./challenge-submission";

// Evidencia de una misión (ADR-067): texto acotado y hasta tres imágenes que suben directo al
// bucket con presign y sin confirmación (`uploadToBucket`, ADR-121). La imagen que se quita de la
// lista se borra del bucket (ADR-122).

const ERROR_COPY: Record<SubmitDenial, ClientCopyCode> = {
  DISABLED: "T-2442",
  NOT_FOUND: "T-2441",
  NOT_OPEN: "T-2438",
  NOT_ELIGIBLE: "T-2440",
  ALREADY: "T-2439",
  TERM_CLOSED: "T-2443",
  // El formulario no tiene preguntas: ninguno de sus rechazos pinta el texto de la trivia.
  // `INCOMPLETE` es de la trivia y acá no llega; el tipo pide todas las razones.
  INVALID_INPUT: "T-3262",
  REQUEST_CONFLICT: "T-2444",
  INCOMPLETE: "T-3262",
};

interface UploadedFile {
  key: string;
  preview: string;
  name: string;
}

function Preview({ src, name }: { src: string; name: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: la miniatura es un blob local, no un recurso servido
    <img src={src} alt={name} className="size-24 rounded-lg border border-borde object-cover" />
  );
}

type EvidenceFilesProps = {
  allowedTypes: string[];
  files: UploadedFile[];
  uploading: boolean;
  disabled: boolean;
  onAdd: (file: File) => Promise<void>;
  onRemove: (key: string) => void;
};

function EvidenceFiles({
  allowedTypes,
  files,
  uploading,
  disabled,
  onAdd,
  onRemove,
}: EvidenceFilesProps) {
  return (
    <div className="flex flex-col gap-2">
      <label
        className={`boton-secundario inline-block min-h-9 cursor-pointer px-4 py-1 text-sm ${uploading ? "opacity-60" : ""}`}
      >
        <span aria-hidden="true">{t("T-2429")}</span>
        <input
          type="file"
          accept={allowedTypes.join(",")}
          capture="environment"
          disabled={disabled}
          onChange={(event) => {
            const picker = event.currentTarget;
            const file = picker.files?.[0];
            if (!file) return;
            // El selector queda vacío también al rechazar: con el archivo puesto, volver a elegir ese
            // mismo no dispara `change` y no avisa.
            void onAdd(file).finally(() => {
              picker.value = "";
            });
          }}
          className="sr-only"
        />
      </label>
      {files.length > 0 ? (
        <ul className="flex list-none flex-wrap gap-3 p-0">
          {files.map((file) => (
            <li key={file.key} className="flex flex-col items-start gap-1">
              <Preview src={file.preview} name={file.name} />
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs font-semibold underline"
                onClick={() => onRemove(file.key)}
              >
                <XIcon />
                {t("T-1489")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type Limits = { maxFiles: number; minBytes: number; maxBytes: number; allowedTypes: string[] };

/** Por qué ese archivo no se sube, o `null` si entra. Cada borde del tamaño dice el suyo. */
function rejectionOf(file: File, uploaded: number, limits: Limits): string | null {
  const [wrongType, tooBig, tooMany] = tList("T-2430");
  if (uploaded >= limits.maxFiles) return tooMany;
  if (!limits.allowedTypes.includes(file.type)) return wrongType;
  if (file.size < limits.minBytes) return t("T-3264");
  return file.size > limits.maxBytes ? tooBig : null;
}

type Props = SubmissionProps &
  Limits & {
    textMin: number;
    textMax: number;
    onDiscard: (input: unknown) => Promise<void>;
  };

/** Las imágenes ya subidas al bucket; `tell` avisa por qué una no entró. */
function useEvidenceFiles(
  limits: Limits,
  onDiscard: Props["onDiscard"],
  tell: (message: string) => void,
) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    return () => {
      for (const file of files) URL.revokeObjectURL(file.preview);
    };
  }, [files]);

  async function addFile(file: File) {
    tell("");
    const rejection = rejectionOf(file, files.length, limits);
    if (rejection !== null) {
      tell(rejection);
      return;
    }
    setUploading(true);
    try {
      const { key } = await uploadToBucket(file, {
        presign: {
          url: "/api/retos/evidencia/presign",
          body: { contentType: file.type, byteSize: file.size },
        },
      });
      setFiles((current) => [
        ...current,
        { key, preview: URL.createObjectURL(file), name: file.name },
      ]);
    } catch {
      // Cualquier fallo lleva el texto de la evidencia: lo que diga la casa no se repite acá.
      tell(tList("T-2430")[3]);
    } finally {
      setUploading(false);
    }
  }

  // La imagen sale de la lista sin esperar a la casa, que borra el objeto. Si la acción se rechaza,
  // la pantalla sigue y el objeto queda en el bucket.
  function removeFile(key: string) {
    setFiles((current) => current.filter((file) => file.key !== key));
    void onDiscard({ key }).catch(() => undefined);
  }

  return { files, uploading, addFile, removeFile };
}

export function EvidenceUploader({
  challengeId,
  onSubmit,
  textMin,
  textMax,
  onDiscard,
  ...limits
}: Props) {
  const inputId = useId();
  const [text, setText] = useState("");
  const { ready, pending, message, setMessage, reply, send } = useChallengeSubmission(
    { challengeId, onSubmit },
    ERROR_COPY,
  );
  const { files, uploading, addFile, removeFile } = useEvidenceFiles(limits, onDiscard, setMessage);
  const cleanText = text.trim();
  const textValid = cleanText.length >= textMin && cleanText.length <= textMax;

  function submit() {
    if (!ready || uploading) return;
    if (!textValid) {
      setMessage(t("T-3261", { min: textMin, max: textMax }));
      return;
    }
    send({ text: cleanText, keys: files.map((file) => file.key) });
  }

  if (reply?.ok) {
    return (
      <output className="block font-semibold" aria-live="polite">
        {t("T-2431")}
      </output>
    );
  }

  return (
    <ActionForm
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      aria-busy={pending || uploading}
      className="flex flex-col gap-5"
    >
      <p id={`${inputId}-help`} className="text-sm text-tinta-suave">
        {t("T-2427", { min: textMin, max: textMax })}
      </p>
      <label htmlFor={inputId} className="flex flex-col gap-1">
        <span className="eyebrow text-xs">{t("T-2428")}</span>
        <textarea
          id={inputId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          minLength={textMin}
          maxLength={textMax}
          rows={4}
          required
          aria-describedby={`${inputId}-help ${inputId}-count`}
          className={inputClass}
        />
        <span id={`${inputId}-count`} className="text-xs text-tinta-suave">
          {cleanText.length} / {textMin}–{textMax}
        </span>
      </label>

      <EvidenceFiles
        allowedTypes={limits.allowedTypes}
        files={files}
        uploading={uploading}
        disabled={uploading || files.length >= limits.maxFiles}
        onAdd={addFile}
        onRemove={removeFile}
      />

      <SubmissionStatus pending={pending} message={message} />
      <button
        type="submit"
        disabled={!ready || uploading}
        className="boton-primario self-start disabled:opacity-60"
      >
        {tList("T-2420")[2]}
      </button>
    </ActionForm>
  );
}
