"use client";

import { type ReactNode, type RefObject, useRef, useState } from "react";
import { ActionForm } from "@/shared/ui/ActionForm";
import type { FilePickerLabels } from "@/shared/ui/FilePicker";
import { uploadErrorMessage } from "@/shared/ui/upload-error";

// Lo común de las subidas directas al bucket (ADR-022): los bytes no pasan por la app.

export type UploadLabels = FilePickerLabels & {
  help: string;
  uploading: string; // con {nombre}
  done: string;
  errorType: string;
  errorSize: string;
  errorUpload: string;
  errorFile: string;
};

type State =
  | { kind: "idle" }
  | { kind: "uploading"; name: string }
  | { kind: "done" }
  | { kind: "error"; message: string };

type Options<Result> = {
  labels: UploadLabels;
  minBytes: number;
  maxBytes: number;
  /** Lo que impide subir ese archivo, además del tamaño. */
  problem: (file: File) => string | null;
  send: (file: File) => Promise<Result>;
  onDone: (result: Result, clear: () => void) => void;
};

type Upload = {
  file: File | null;
  input: RefObject<HTMLInputElement | null>;
  state: State;
  choose: (next: File | null) => void;
  submit: () => void;
};

export function useUpload<Result>(options: Options<Result>): Upload {
  const { labels, minBytes, maxBytes, problem, send, onDone } = options;
  const uploading = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  function clear() {
    if (input.current) input.current.value = "";
    setFile(null);
  }

  async function upload(file: File) {
    if (uploading.current) return;
    const message =
      problem(file) ?? (file.size < minBytes || file.size > maxBytes ? labels.errorSize : null);
    if (message !== null) {
      setState({ kind: "error", message });
      return;
    }
    uploading.current = true;
    setState({ kind: "uploading", name: file.name });
    try {
      const result = await send(file);
      setState({ kind: "done" });
      onDone(result, clear);
    } catch (error) {
      setState({ kind: "error", message: uploadErrorMessage(error, labels.errorUpload) });
    } finally {
      uploading.current = false;
    }
  }

  return {
    file,
    input,
    state,
    choose(next) {
      setFile(next);
      setState({ kind: "idle" });
    },
    submit() {
      if (file) void upload(file);
      else setState({ kind: "error", message: labels.errorFile });
    },
  };
}

type Props = {
  upload: Upload;
  labels: UploadLabels;
  helpId: string;
  /** Cómo se acomodan los campos. */
  fieldsClass: string;
  children: ReactNode;
};

export function UploadForm({ upload, labels, helpId, fieldsClass, children }: Props) {
  const { state } = upload;
  return (
    <ActionForm
      onSubmit={(event) => {
        event.preventDefault();
        upload.submit();
      }}
      className="admin-upload flex min-w-0 flex-col gap-5"
      aria-busy={state.kind === "uploading"}
    >
      <p id={helpId} className="text-sm text-tinta-suave">
        {labels.help}
      </p>
      <fieldset
        disabled={state.kind === "uploading" || state.kind === "done"}
        className={fieldsClass}
      >
        {children}
      </fieldset>
      <output className="block text-sm font-semibold" aria-live="polite">
        {state.kind === "uploading" ? labels.uploading.replace("{nombre}", state.name) : null}
        {state.kind === "done" ? labels.done : null}
        {state.kind === "error" ? (
          <span
            role="alert"
            className="inline-block rounded-lg bg-oe-orange px-2 py-1 text-oe-navy"
          >
            {state.message}
          </span>
        ) : null}
      </output>
    </ActionForm>
  );
}

type UploadFieldProps = { id: string; label: string | undefined; children: ReactNode };

export function UploadField({ id, label, children }: UploadFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}
