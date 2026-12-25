"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { mediaUrl } from "@/shared/lib/media";
import { ActionForm } from "@/shared/ui/ActionForm";
import { uploadToBucket } from "@/shared/ui/bucket-upload";
import { UploadError, uploadErrorMessage } from "@/shared/ui/upload-error";

// Foto propia (ADR-034): selección local → confirmación explícita → subida directa al bucket
// (`uploadToBucket`, ADR-121). El servidor vuelve a comprobar su propiedad.

type Labels = {
  field: string;
  button: string;
  help: string;
  remove: string;
  uploading: string;
  done: string;
  errorFile: string;
  errorUpload: string;
  alt: string;
  choose: string;
  replace: string;
  clear: string;
  selected: string;
  preview: string;
  removing: string;
  removed: string;
};

type Limits = { allowedTypes: string[]; minBytes: number; maxBytes: number };

type Props = Limits & {
  currentAssetId: string | null;
  labels: Labels;
  onChange: (assetId: string | null) => Promise<{ ok: boolean; error?: string }>;
};

type State =
  | { kind: "idle" }
  | { kind: "uploading"; name: string }
  | { kind: "removing" }
  | { kind: "done" }
  | { kind: "removed" }
  | { kind: "error"; message: string };

/** Sube la foto al bucket y responde el id del medio confirmado. */
async function uploadPhoto(file: File): Promise<string> {
  const { confirmation } = await uploadToBucket(file, {
    presign: {
      url: "/api/media/presign",
      body: {
        filename: file.name,
        contentType: file.type,
        byteSize: file.size,
        visibility: "PRIVATE",
        purpose: "photo",
      },
    },
    confirm: {
      url: "/api/media/confirm",
      body: { filename: file.name, visibility: "PRIVATE", purpose: "photo" },
    },
  });
  const { id } = (await confirmation.json()) as { id: string };
  return id;
}

function usePreviewUrl(file: File | null, allowedTypes: string[]): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !allowedTypes.includes(file.type)) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, allowedTypes]);
  return url;
}

/** Guarda o quita la foto, una operación a la vez, y dice en qué va. */
function usePhotoChange(onChange: Props["onChange"], errorUpload: string) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function perform(working: State, done: State, work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setState(working);
    try {
      await work();
      setState(done);
      router.refresh();
    } catch (error) {
      unstable_rethrow(error);
      setState({ kind: "error", message: uploadErrorMessage(error, errorUpload) });
    } finally {
      inFlight.current = false;
    }
  }

  async function save(assetId: string | null) {
    const result = await onChange(assetId);
    if (!result.ok) throw new UploadError(result.error ?? errorUpload);
  }

  return { state, setState, perform, save };
}

const kilobytes = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function Photo({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return (
      <div
        aria-hidden="true"
        className="size-24 shrink-0 rounded-full border border-borde bg-fondo-suave"
      />
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: vista previa local o URL de medio privado (ADR-022)
    <img
      src={src}
      alt={alt}
      width={96}
      height={96}
      className="size-24 shrink-0 rounded-full border border-borde object-cover"
    />
  );
}

function StatusMessage({ state, labels }: { state: State; labels: Labels }) {
  switch (state.kind) {
    case "idle":
      return null;
    case "uploading":
      return labels.uploading.replace("{nombre}", state.name);
    case "error":
      return (
        <p role="alert" className="inline-block rounded-lg bg-oe-orange px-2 py-1 text-oe-navy">
          {state.message}
        </p>
      );
    default:
      return labels[state.kind];
  }
}

/** La foto elegida y todavía sin subir. */
function useSelectedPhoto({ allowedTypes, minBytes, maxBytes }: Limits) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const isValid = (candidate: File) =>
    allowedTypes.includes(candidate.type) &&
    candidate.size <= maxBytes &&
    candidate.size >= minBytes;
  const preview = usePreviewUrl(file, allowedTypes);

  function resetFile() {
    setFile(null);
    if (input.current) input.current.value = "";
  }

  return {
    input,
    file,
    setFile,
    isValid,
    valid: file !== null && isValid(file),
    preview,
    resetFile,
  };
}

export function PhotoUploader({ currentAssetId, labels, onChange, ...limits }: Props) {
  const { state, setState, perform, save } = usePhotoChange(onChange, labels.errorUpload);
  const inputId = useId();
  const busy = state.kind === "uploading" || state.kind === "removing";
  const { input, file, setFile, isValid, valid, preview, resetFile } = useSelectedPhoto(limits);

  async function upload() {
    if (!file) return;
    if (!valid) {
      setState({ kind: "error", message: labels.errorFile });
      input.current?.focus();
      return;
    }
    await perform({ kind: "uploading", name: file.name }, { kind: "done" }, async () => {
      await save(await uploadPhoto(file));
      resetFile();
    });
  }

  return (
    <ActionForm
      aria-label={labels.field}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void upload();
      }}
      className="flex flex-col gap-4"
    >
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <legend className="mb-3 font-bold">{labels.field}</legend>
        <div className="flex flex-wrap items-start gap-5">
          <Photo
            src={preview ?? (currentAssetId ? mediaUrl(currentAssetId, 480) : null)}
            alt={preview ? labels.preview : labels.alt}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <label htmlFor={inputId} className="sr-only">
              {labels.field}
            </label>
            <input
              ref={input}
              id={inputId}
              type="file"
              accept={limits.allowedTypes.join(",")}
              aria-describedby={`${inputId}-help ${inputId}-selection`}
              aria-invalid={file && !valid ? true : undefined}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (!selected) return;
                setFile(selected);
                setState(
                  isValid(selected)
                    ? { kind: "idle" }
                    : { kind: "error", message: labels.errorFile },
                );
              }}
              className="sr-only"
              tabIndex={-1}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="boton-secundario text-sm"
              >
                {file ? labels.replace : labels.choose}
              </button>
              {file ? (
                <button
                  type="button"
                  onClick={() => {
                    resetFile();
                    setState({ kind: "idle" });
                  }}
                  className="boton-secundario text-sm"
                >
                  {labels.clear}
                </button>
              ) : null}
            </div>
            <p
              id={`${inputId}-selection`}
              className="min-w-0 break-words text-sm"
              aria-live="polite"
            >
              {file ? `${file.name} · ${kilobytes.format(file.size / 1024)} KB` : labels.selected}
            </p>
          </div>
        </div>
        <p id={`${inputId}-help`} className="max-w-prose text-sm text-tinta-suave">
          {labels.help}
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={!valid} className="boton-primario self-start">
            {labels.button}
          </button>
          {currentAssetId ? (
            <button
              type="button"
              onClick={() =>
                void perform({ kind: "removing" }, { kind: "removed" }, () => save(null))
              }
              className="boton-secundario self-start text-sm"
            >
              {labels.remove}
            </button>
          ) : null}
        </div>
      </fieldset>
      <div aria-live="polite" aria-atomic="true" className="text-sm font-semibold">
        <StatusMessage state={state} labels={labels} />
      </div>
    </ActionForm>
  );
}
