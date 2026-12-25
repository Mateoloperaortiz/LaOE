"use client";

import { useEffect, useRef } from "react";

export function RequestResult({ message }: { message: string }) {
  const ref = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <output
      ref={ref}
      tabIndex={-1}
      className="block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy"
    >
      {message}
    </output>
  );
}
