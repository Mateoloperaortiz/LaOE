"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { preservePageScroll } from "@/shared/lib/navigation-scroll";
import { uploadToBucket } from "@/shared/ui/bucket-upload";
import { FilePicker } from "@/shared/ui/FilePicker";
import { controlClass } from "@/shared/ui/field-class";
import { UploadForm, type UploadLabels, useUpload } from "./UploadForm";

type Labels = UploadLabels & {
  button: string;
  visibility: string;
  visibilityOptions: [string, string]; // [pública, privada]
};

type Props = {
  allowedTypes: string[];
  minBytes: number;
  maxBytes: number;
  labels: Labels;
  successHref: string;
};

export function MediaUploader({ allowedTypes, minBytes, maxBytes, labels, successHref }: Props) {
  const router = useRouter();
  const inputId = useId();
  const visibilityId = useId();
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");

  const upload = useUpload({
    labels,
    minBytes,
    maxBytes,
    problem: (file) => (allowedTypes.includes(file.type) ? null : labels.errorType),
    send: (file) =>
      uploadToBucket(file, {
        presign: {
          url: "/api/media/presign",
          body: {
            filename: file.name,
            contentType: file.type,
            byteSize: file.size,
            visibility,
          },
        },
        confirm: { url: "/api/media/confirm", body: { filename: file.name, visibility } },
      }),
    onDone(_result, clear) {
      clear();
      router.push(successHref, {
        scroll: !preservePageScroll(successHref, window.location.pathname, window.location.origin),
      });
      router.refresh();
      // Las variantes las genera el outbox en segundos: se vuelve a leer el listado.
      setTimeout(() => router.refresh(), 4_000);
    },
  });

  return (
    <UploadForm
      upload={upload}
      labels={labels}
      helpId={`${inputId}-help`}
      fieldsClass="flex min-w-0 flex-col gap-4"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <FilePicker
          id={inputId}
          label={labels.button}
          labels={labels}
          file={upload.file}
          onChange={upload.choose}
          inputRef={upload.input}
          accept={allowedTypes.join(",")}
          aria-describedby={`${inputId}-help`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={visibilityId} className="eyebrow text-xs">
          {labels.visibility}
        </label>
        <select
          id={visibilityId}
          value={visibility}
          onChange={(event) =>
            setVisibility(event.target.value === "PRIVATE" ? "PRIVATE" : "PUBLIC")
          }
          className={controlClass}
        >
          <option value="PUBLIC">{labels.visibilityOptions[0]}</option>
          <option value="PRIVATE">{labels.visibilityOptions[1]}</option>
        </select>
      </div>
      <button type="submit" className="boton-calido self-start">
        {labels.button}
      </button>
    </UploadForm>
  );
}
