"use client";

import type { ReactNode } from "react";
import { useDismissibleMenu } from "./use-dismissible-menu";

export function ResourceActionMenu({ label, children }: { label: string; children: ReactNode }) {
  const menuRef = useDismissibleMenu({ escapeNeedsFocus: true });
  return (
    <details ref={menuRef} className="admin-row-actions-menu">
      <summary className="boton-secundario min-h-11 cursor-pointer px-4 py-2 text-sm">
        {label}
      </summary>
      <div className="mt-2 flex flex-col items-stretch gap-2 rounded-xl border border-borde bg-fondo p-2">
        {children}
      </div>
    </details>
  );
}
