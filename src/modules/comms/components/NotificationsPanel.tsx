"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { isStandalone } from "@/shared/ui/is-standalone";
import { DoneNotice } from "@/shared/ui/Notice";
import {
  activateSubscription,
  checkSubscription,
  forgetSubscription,
  isIos,
  isPushSupported,
  registerServiceWorker,
  vapidKeyToBytes,
} from "./push-client";

type Labels = {
  enable: string;
  disable: string;
  enabled: string;
  enabledNow: string;
  blocked: string;
  unsupported: string;
  notConfigured: string;
  iosInstall: string;
  install: string;
  installed: string;
  installHint: string;
  failed: string;
};

type Props = {
  vapidPublicKey: string | null;
  /** Endpoints que el servidor tiene de la persona, unidos por salto de línea (como en PwaRegistrar). */
  serverEndpointsKey: string;
  labels: Labels;
};

type Status =
  | "checking"
  | "unsupported"
  | "not-configured"
  | "ios-install"
  | "blocked"
  | "idle"
  | "working"
  | "subscribed"
  | "just-enabled"
  | "failed";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/** Por qué este dispositivo no puede recibir avisos, si hay un motivo. */
function unavailableStatus(vapidPublicKey: string | null): Status | null {
  if (isIos() && !isStandalone()) return "ios-install";
  if (!isPushSupported()) return "unsupported";
  return vapidPublicKey ? null : "not-configured";
}

function InstallOffer({ labels }: { labels: Labels }) {
  const [standalone, setStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setStandalone(isStandalone());
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (installPrompt) {
    return (
      <button
        type="button"
        className="boton-secundario"
        onClick={() => {
          installPrompt.prompt();
          setInstallPrompt(null);
        }}
      >
        {labels.install}
      </button>
    );
  }
  return (
    <p className="text-sm text-tinta-suave">{standalone ? labels.installed : labels.installHint}</p>
  );
}

type ControlsProps = {
  status: Status;
  labels: Labels;
  enable: () => void;
  disable: () => void;
};

function PushControls({ status, labels, enable, disable }: ControlsProps) {
  switch (status) {
    case "checking":
      return null;
    case "ios-install":
      return <p className="max-w-prose">{labels.iosInstall}</p>;
    case "unsupported":
      return <p className="max-w-prose">{labels.unsupported}</p>;
    case "not-configured":
      return <p className="max-w-prose">{labels.notConfigured}</p>;
    case "blocked":
      return <p className="max-w-prose">{labels.blocked}</p>;
    case "subscribed":
    case "just-enabled":
      return (
        <div className="flex flex-col items-start gap-3">
          <DoneNotice>{status === "just-enabled" ? labels.enabledNow : labels.enabled}</DoneNotice>
          <button type="button" className="boton-secundario" onClick={disable}>
            {labels.disable}
          </button>
        </div>
      );
    default:
      return (
        <div className="flex flex-col items-start gap-3">
          <button
            type="button"
            className="boton-primario disabled:opacity-50"
            disabled={status === "working"}
            onClick={enable}
          >
            {labels.enable}
          </button>
          {status === "failed" ? (
            <p className="rounded-lg bg-oe-orange px-2 py-1 text-sm text-oe-navy">
              {labels.failed}
            </p>
          ) : null}
        </div>
      );
  }
}

// Activar y desactivar las notificaciones en este dispositivo e instalar Mi OE (ADR-038). El
// servidor no sabe cuál es "este" dispositivo: lo resuelve el navegador con su suscripción.
export function NotificationsPanel({ vapidPublicKey, serverEndpointsKey, labels }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const unavailable = unavailableStatus(vapidPublicKey);
    if (unavailable) {
      setStatus(unavailable);
      return;
    }
    let cancelled = false;
    (async () => {
      const registration = await registerServiceWorker();
      if (cancelled) {
        return;
      }
      // No basta que el navegador tenga una suscripción: «recibe» es que la casa la tenga registrada.
      // Una huérfana (local sí, en el servidor no) cae a Activar, que con el gesto la reemplaza.
      const serverEndpoints = serverEndpointsKey ? serverEndpointsKey.split("\n") : [];
      const local = registration ? await registration.pushManager.getSubscription() : null;
      const known = Boolean(local && serverEndpoints.includes(local.endpoint));
      const state = registration ? await checkSubscription(registration, serverEndpoints) : "none";
      if (cancelled) {
        return;
      }
      if (state === "subscribed") {
        setStatus("subscribed");
        if (!known) {
          router.refresh();
        }
      } else if (state === "unregistered") {
        setStatus("failed");
      } else if (Notification.permission === "denied") {
        setStatus("blocked");
      } else {
        setStatus("idle");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, serverEndpointsKey, vapidPublicKey]);

  async function enable() {
    if (!vapidPublicKey) {
      return;
    }
    setStatus("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "idle");
        return;
      }
      const registration = await registerServiceWorker();
      if (!registration) {
        setStatus("failed");
        return;
      }
      const saved = await activateSubscription(registration, vapidKeyToBytes(vapidPublicKey));
      setStatus(saved ? "just-enabled" : "failed");
      router.refresh();
    } catch {
      setStatus("failed");
    }
  }

  async function disable() {
    setStatus("working");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await forgetSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setStatus("idle");
      router.refresh();
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PushControls status={status} labels={labels} enable={enable} disable={disable} />
      {status === "ios-install" ? null : <InstallOffer labels={labels} />}
    </div>
  );
}
