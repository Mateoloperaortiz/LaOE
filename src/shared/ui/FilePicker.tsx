import type { ReactNode, RefObject } from "react";

const MEGABYTE = 1024 * 1024;
const oneDecimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function describeFile(file: File): string {
  const large = file.size >= MEGABYTE;
  return `${file.name} · ${oneDecimal.format(file.size / (large ? MEGABYTE : 1024))} ${large ? "MB" : "KB"}`;
}

export type FilePickerLabels = {
  chooseFile: string;
  noFile: string;
  replaceFile: string;
  removeFile: string;
};

/** Campo de archivo con el nombre y el peso del elegido; `onChange(null)` es que se quitó. */
export function FilePicker({
  id,
  label,
  labels,
  file,
  onChange,
  inputRef,
  ...input
}: {
  id: string;
  label: ReactNode;
  labels: FilePickerLabels;
  file: File | null;
  onChange: (file: File | null) => void;
  /** Quien sube el archivo vacía el control al terminar. */
  inputRef: RefObject<HTMLInputElement | null>;
  name?: string;
  accept: string;
  required?: boolean;
  disabled?: boolean;
  "aria-describedby"?: string;
}) {
  return (
    <>
      <label htmlFor={id} className="eyebrow text-xs">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        {...input}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className="peer sr-only"
      />
      <label
        htmlFor={id}
        className="admin-file-picker flex min-w-0 cursor-pointer flex-wrap items-center gap-3 rounded-xl border border-dashed border-borde p-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-titulo"
      >
        <span className="font-semibold text-titulo">
          {file ? labels.replaceFile : labels.chooseFile}
        </span>
        <span className="min-w-0 break-all text-sm text-tinta-suave">
          {file ? describeFile(file) : labels.noFile}
        </span>
      </label>
      {file ? (
        <button
          type="button"
          className="self-start text-sm font-semibold underline"
          onClick={() => {
            if (inputRef.current) inputRef.current.value = "";
            onChange(null);
          }}
        >
          {labels.removeFile}
        </button>
      ) : null}
    </>
  );
}
