"use client";

import { useEffect } from "react";
import { checkSubscription, isPushSupported, registerServiceWorker } from "./push-client";

type Props = {
  /** Endpoints registrados para la persona: si el de este navegador no está, se vuelve a registrar. */
  serverEndpointsKey: string;
};

// Registra el service worker en Mi OE (ADR-038) y, si este navegador ya tiene una suscripción que
// el servidor no conoce (otra persona entró antes, o se limpió), la registra para el actor; si era
// de otra persona, `checkSubscription` la renueva en vez de pedir que se reasigne (ADR-113).
export function PwaRegistrar({ serverEndpointsKey }: Props) {
  useEffect(() => {
    if (!isPushSupported()) {
      return;
    }
    let cancelled = false;
    (async () => {
      const registration = await registerServiceWorker();
      if (registration && !cancelled) {
        await checkSubscription(registration, serverEndpointsKey.split("\n"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverEndpointsKey]);
  return null;
}
