"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { t } from "@/shared/copy/client";
import { useCloseTo, useModalPanel } from "@/shared/ui/use-overlay";

// La URL es la fuente de verdad; el dialog solo aporta modalidad y navegación por teclado.
export function ResourcePanel({
  title,
  closeHref,
  children,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const { close, closing } = useCloseTo(closeHref, dialog);
  const [busy, setBusy] = useState(false);

  useModalPanel(dialog, heading);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const updateBusy = () => setBusy(Boolean(element.querySelector('[aria-busy="true"]')));
    const observer = new MutationObserver(updateBusy);
    // El formulario ocupado puede desmontarse al llegar el resultado de la navegación.
    observer.observe(element, {
      attributes: true,
      attributeFilter: ["aria-busy"],
      childList: true,
      subtree: true,
    });
    updateBusy();
    return () => observer.disconnect();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="admin-panel fixed inset-y-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-none border-0 border-l border-borde bg-fondo p-0 text-tinta shadow-2xl backdrop:bg-oe-navy/50 sm:max-w-[40rem]"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="admin-panel-header flex shrink-0 items-start justify-between gap-4 border-b border-borde bg-fondo px-5 py-4 sm:px-8 sm:py-5">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="text-display-md outline-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={closing || busy}
            className="boton-secundario min-h-11 shrink-0 px-4 py-2 text-sm disabled:opacity-60"
          >
            {t("T-291")}
          </button>
        </div>
        <div className="admin-panel-body flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-5 sm:p-8">
          {children}
        </div>
      </div>
    </dialog>
  );
}
