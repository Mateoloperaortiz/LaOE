"use client";

import type { ReactNode } from "react";
import { isStandalone } from "@/shared/ui/is-standalone";

export function AppleWalletLink({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  return (
    <a
      href="/api/wallet/apple"
      target="_blank"
      rel="noopener"
      className={className}
      onClick={(event) => {
        // ADR-040: evita la ventana secundaria que quedó en blanco en la PWA de iPhone.
        // Se conserva la navegación nativa y el gesto del usuario, sin fetch ni blob.
        event.currentTarget.target = isStandalone() ? "_self" : "_blank";
      }}
    >
      {children}
    </a>
  );
}
