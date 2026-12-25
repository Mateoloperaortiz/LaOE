"use client";

import { useRouter } from "next/navigation";
import { checkInPathFrom } from "@/shared/lib/occasion-public-id";
import { QrReader } from "./LectorCarnet";

// El lector de «Asistencia» en Mi OE (ADR-160): lee el QR que muestra el anfitrión y abre su pantalla
// de registro, `/a/<id público>`. No registra nada: el registro, el código rotativo y sus estados son
// de esa pantalla.

type Labels = {
  scan: string;
  stop: string;
  upload: string;
  cameraError: string;
  photoError: string;
  scanError: string;
  /** El QR no es de una ocasión de la OE. */
  notOccasion: string;
};

export function CheckInReader({ labels }: { labels: Labels }) {
  const router = useRouter();
  const { notOccasion, ...reader } = labels;
  return (
    <QrReader
      labels={reader}
      onScan={async (token) => {
        const path = checkInPathFrom(token, window.location.origin);
        if (!path) {
          return { ok: false, message: notOccasion };
        }
        router.push(path);
        return { ok: true, message: "" };
      }}
    />
  );
}
