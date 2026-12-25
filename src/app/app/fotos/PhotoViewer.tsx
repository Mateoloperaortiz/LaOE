"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";
import { trapFocus } from "@/app/_ui/trap-focus";
import type { GalleryPhoto } from "@/modules/content";
import { t } from "@/shared/copy/client";
import { ArrowLeftIcon } from "@/shared/ui/icons/ArrowLeftIcon";
import { ArrowRightIcon } from "@/shared/ui/icons/ArrowRightIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { photoSource } from "./photo-source";
import styles from "./photos.module.css";

type ViewerState = { index: number; trigger: HTMLButtonElement };

/** Más fotos que las ya cargadas; `loadMore` resuelve con cuántas llegaron. */
export type PhotoPaging = {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  loadMore: () => Promise<number>;
};

function ViewerButton({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: ComponentType<{ size?: number }>;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.viewerButton}
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon size={24} />
    </button>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={styles.viewerRetry} onClick={onClick}>
      {t("T-3293")}
    </button>
  );
}

/** Va con `key` de la foto: al cambiar de foto la carga y los reintentos arrancan de cero. */
function ViewerImage({ photo }: { photo: GalleryPhoto }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: bytes privados con sesión; solo se carga la versión grande al abrir el visor. */}
      <img
        key={attempt}
        src={photoSource(photo, 2400)}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        decoding="async"
        draggable={false}
        className={status === "error" ? styles.failedPhoto : undefined}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("error")}
      />
      {status !== "ready" ? (
        <div className={styles.viewerImageStatus}>
          <output>{t(status === "error" ? "T-3292" : "T-3291")}</output>
          {status === "error" ? (
            <RetryButton
              onClick={() => {
                setStatus("loading");
                setAttempt((value) => value + 1);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** La foto grande: deslizar a los lados pasa a la anterior o a la siguiente. */
function ViewerPicture({
  photo,
  onMove,
}: {
  photo: GalleryPhoto;
  onMove: (offset: number) => void;
}) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  return (
    <figure
      className={styles.viewerPicture}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchStart.current =
          touch && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const touch = event.changedTouches[0];
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          onMove(dx > 0 ? -1 : 1);
        }
      }}
    >
      <ViewerImage key={photo.id} photo={photo} />
    </figure>
  );
}

export function usePhotoViewer() {
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  return {
    open: (index: number, trigger: HTMLButtonElement) => setViewer({ index, trigger }),
    viewer: {
      state: viewer,
      onChange: (index: number) => setViewer((current) => (current ? { ...current, index } : null)),
      onClose: () => setViewer(null),
    },
  };
}

/** Un `<dialog>` modal mientras `open`: al abrirse, la página de atrás deja de desplazarse. */
function useModal(open: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);
  return dialog;
}

/** Si siguen llegando fotos, o si no llegaron. */
function PageStatus({ paging, onRetry }: { paging: PhotoPaging | undefined; onRetry: () => void }) {
  return (
    <div className={styles.viewerPageStatus}>
      <output aria-live="polite">
        {paging?.loading ? t("T-3291") : paging?.failed ? t("T-3292") : null}
      </output>
      {paging?.failed ? <RetryButton onClick={onRetry} /> : null}
    </div>
  );
}

export function PhotoViewer({
  photos,
  title,
  total,
  viewer,
  paging,
}: {
  photos: GalleryPhoto[];
  title: string;
  total: number;
  viewer: ReturnType<typeof usePhotoViewer>["viewer"];
  paging?: PhotoPaging;
}) {
  const isOpen = viewer.state !== null;
  const index = viewer.state?.index ?? 0;
  const photo = photos[index];
  const dialog = useModal(isOpen);
  const navigationRequest = useRef(0);
  const move = (offset: number) => {
    const request = ++navigationRequest.current;
    const next = index + offset;
    if (next < 0) return;
    if (next < photos.length) {
      viewer.onChange(next);
    } else if (paging?.hasMore && !paging.loading) {
      void paging.loadMore().then((added) => {
        if (added && request === navigationRequest.current && dialog.current?.open) {
          viewer.onChange(next);
        }
      });
    }
  };
  return (
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label={t("T-3297")}
      onClose={() => {
        navigationRequest.current += 1;
        const trigger = viewer.state?.trigger;
        viewer.onClose();
        trigger?.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }
        trapFocus(event, "button:not([disabled])");
      }}
    >
      {isOpen && photo ? (
        <div className={styles.viewerContent}>
          <header className={styles.viewerToolbar}>
            <div>
              <p>{title}</p>
              <p className={styles.viewerCount} aria-live="polite" aria-atomic="true">
                {t("T-3289", { actual: index + 1, total })}
              </p>
            </div>
            <ViewerButton
              icon={XIcon}
              label={t("T-3286")}
              onClick={() => dialog.current?.close()}
            />
          </header>
          <div className={styles.viewerMain}>
            <ViewerButton
              icon={ArrowLeftIcon}
              label={t("T-3287")}
              disabled={index === 0}
              onClick={() => move(-1)}
            />
            <ViewerPicture photo={photo} onMove={move} />
            <ViewerButton
              icon={ArrowRightIcon}
              label={t("T-3288")}
              disabled={paging?.loading || (index === photos.length - 1 && !paging?.hasMore)}
              onClick={() => move(1)}
            />
          </div>
          <PageStatus paging={paging} onRetry={() => move(1)} />
        </div>
      ) : null}
    </dialog>
  );
}
