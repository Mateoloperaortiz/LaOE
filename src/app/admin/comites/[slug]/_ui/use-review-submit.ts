"use client";

import { useRef, useState } from "react";
import { uploadErrorMessage } from "@/shared/ui/upload-error";

/** El archivo elegido, si lo hay y cabe. */
export function pickedFile(data: FormData, name: string, maxBytes: number): File | null {
  const file = data.get(name);
  return file instanceof File && file.size > 0 && file.size <= maxBytes ? file : null;
}

/** El envío de una versión para aval: uno a la vez, con el error de lo que falló a la vista. */
export function useReviewSubmit(fallback: string) {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function fail(message: string) {
    if (!busy.current) setError(message);
  }

  async function run(send: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      await send();
    } catch (cause) {
      setError(uploadErrorMessage(cause, fallback));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return { loading, error, fail, run };
}
