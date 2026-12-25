"use client";

import { useLiveData } from "@/shared/ui/use-live-data";

// La consola de una ocasión en el proyector (ADR-181): el QR, el código rotativo y cuántos van
// registrados, en vivo por SSE (ADR-179). Nunca muestra nombres: está a la vista de todos.

interface PresentationSnapshot {
  qrSvg: string;
  code: { value: string; secondsLeft: number } | null;
  counts: Record<string, number>;
}

export function OccasionPresentation({
  occasionId,
  initial,
  labels,
}: {
  occasionId: string;
  initial: PresentationSnapshot;
  labels: { scan: string; registered: string };
}) {
  const snapshot = useLiveData(`/api/ocasiones/${occasionId}/vivo`, initial);
  const registered = (snapshot.counts.APPROVED ?? 0) + (snapshot.counts.PENDING ?? 0);
  return (
    <div className="presentacion-qr">
      <div
        className="presentacion-qr-imagen"
        // El SVG lo arma el servidor con la dirección de registro (ADR-035): no trae nada del usuario.
        // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG del QR generado en el servidor.
        dangerouslySetInnerHTML={{ __html: snapshot.qrSvg }}
      />
      <div className="flex flex-col gap-6">
        <p className="presentacion-titulo">{labels.scan}</p>
        {snapshot.code ? <p className="presentacion-codigo">{snapshot.code.value}</p> : null}
        <p aria-live="polite">
          <span className="presentacion-cifra">{registered}</span> {labels.registered}
        </p>
      </div>
    </div>
  );
}
