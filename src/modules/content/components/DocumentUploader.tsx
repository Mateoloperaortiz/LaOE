"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { labelsFromProps } from "@/shared/copy/client";
import { uploadToBucket } from "@/shared/ui/bucket-upload";
import { FilePicker } from "@/shared/ui/FilePicker";
import { controlClass } from "@/shared/ui/field-class";
import { UploadForm, type UploadLabels, useUpload } from "./UploadForm";

type Labels = UploadLabels & {
  /** Título · Tipo · Versión · Audiencia · Archivo PDF (T-494). */
  fields: string[];
  /** La etiqueta de cada tipo por su código, como objeto llano (ADR-126). */
  kinds: Readonly<Record<string, string>>;
  audiences: [string, string];
  errorTitle: string;
  submit: string;
};

type Props = {
  kindCodes: readonly string[];
  minBytes: number;
  maxBytes: number;
  labels: Labels;
};

// Subida de un PDF de normativa (ADR-034).
export function DocumentUploader({ kindCodes, minBytes, maxBytes, labels }: Props) {
  const router = useRouter();
  const base = useId();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState(kindCodes[0] ?? "OTRO");
  const [version, setVersion] = useState("");
  const [audience, setAudience] = useState<"PUBLIC" | "MEMBERS">("MEMBERS");
  const [tituloL, tipoL, versionL, audienciaL, archivoL] = labels.fields;
  const kindLabels = labelsFromProps(labels.kinds);

  const upload = useUpload({
    labels,
    minBytes,
    maxBytes,
    problem(file) {
      if (title.trim().length < 2 || version.trim().length === 0) return labels.errorTitle;
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      return isPdf ? null : labels.errorType;
    },
    async send(file): Promise<{ id: string }> {
      const { confirmation } = await uploadToBucket(file, {
        presign: {
          url: "/api/documentos/presign",
          body: { filename: file.name, byteSize: file.size },
        },
        confirm: {
          url: "/api/documentos/confirm",
          body: {
            filename: file.name,
            title: title.trim(),
            kind,
            version: version.trim(),
            audience,
          },
        },
      });
      return confirmation.json();
    },
    onDone: ({ id }) => router.push(`/admin/documentos/${id}?subido=1`),
  });

  return (
    <UploadForm
      upload={upload}
      labels={labels}
      helpId={`${base}-help`}
      fieldsClass="grid min-w-0 gap-4 sm:grid-cols-2"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${base}-title`} className="eyebrow text-xs">
          {tituloL}
        </label>
        <input
          id={`${base}-title`}
          value={title}
          required
          minLength={2}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          className={`${controlClass} w-full min-w-0`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${base}-kind`} className="eyebrow text-xs">
          {tipoL}
        </label>
        <select
          id={`${base}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          className={controlClass}
        >
          {kindCodes.map((code) => (
            <option key={code} value={code}>
              {kindLabels[code] ?? code}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${base}-version`} className="eyebrow text-xs">
          {versionL}
        </label>
        <input
          id={`${base}-version`}
          value={version}
          required
          maxLength={60}
          onChange={(event) => setVersion(event.target.value)}
          className={`${controlClass} w-full min-w-0`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${base}-audience`} className="eyebrow text-xs">
          {audienciaL}
        </label>
        <select
          id={`${base}-audience`}
          value={audience}
          onChange={(event) => setAudience(event.target.value === "PUBLIC" ? "PUBLIC" : "MEMBERS")}
          className={controlClass}
        >
          <option value="PUBLIC">{labels.audiences[0]}</option>
          <option value="MEMBERS">{labels.audiences[1]}</option>
        </select>
      </div>
      <div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
        <FilePicker
          id={`${base}-file`}
          label={archivoL}
          labels={labels}
          file={upload.file}
          onChange={upload.choose}
          inputRef={upload.input}
          accept="application/pdf,.pdf"
          aria-describedby={`${base}-help`}
        />
      </div>
      <button type="submit" className="boton-calido justify-self-start sm:col-span-2">
        {labels.submit}
      </button>
    </UploadForm>
  );
}
