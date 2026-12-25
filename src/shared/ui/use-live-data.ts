"use client";

import { useEffect, useState } from "react";

/**
 * Lo que manda un flujo en vivo por SSE (ADR-179): cada evento trae el dato entero en JSON. Sin flujo,
 * o ante un evento mal formado, se queda con lo último que llegó.
 */
export function useLiveData<T>(url: string, initial: T): T {
  const [data, setData] = useState(initial);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(url);
    source.onmessage = (event) => {
      try {
        setData(JSON.parse(event.data) as T);
      } catch {
        // Se conserva lo que ya se ve.
      }
    };
    return () => source.close();
  }, [url]);
  return data;
}
