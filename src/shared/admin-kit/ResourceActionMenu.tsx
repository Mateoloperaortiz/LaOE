"use client";

import { type ReactNode, useRef } from "react";
import { useDismissibleMenu } from "./use-dismissible-menu";

export function ResourceActionMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissibleMenu(menu, { escapeNeedsFocus: true });
  return (
    <details ref={menu} className="admin-row-actions-menu">
      <summary className="boton-secundario min-h-11 cursor-pointer px-4 py-2 text-sm">
        {label}
      </summary>
      <div className="mt-2 flex flex-col items-stretch gap-2 rounded-xl border border-borde bg-fondo p-2">
        {children}
      </div>
    </details>
  );
}
