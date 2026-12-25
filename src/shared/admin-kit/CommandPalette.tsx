"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { t } from "@/shared/copy/client";
import { stripAccents } from "@/shared/lib/accents";
import { preservePageScroll } from "@/shared/lib/navigation-scroll";
import { AppLink } from "@/shared/ui/AppLink";
import { SearchIcon } from "@/shared/ui/icons/SearchIcon";

export interface PaletteResult {
  type: string;
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

type Props = {
  endpoint: string;
  /**
   * Los destinos de la barra lateral del actor (ADR-190): se buscan aquí, por su etiqueta, sin
   * preguntarle a la casa, y salen antes que lo que responde el servidor.
   */
  destinations?: PaletteResult[];
  labels: {
    open: string;
    placeholder: string;
    empty: string;
    close: string;
    types: Record<string, string>;
  };
};

const MIN_QUERY = 2;

function folded(value: string): string {
  return stripAccents(value).toLowerCase();
}

/** Los destinos cuya etiqueta contiene lo escrito, sin mirar acentos ni mayúsculas. */
export function matchDestinations(destinations: PaletteResult[], query: string): PaletteResult[] {
  const wanted = folded(query.trim());
  if (wanted.length < MIN_QUERY) {
    return [];
  }
  return destinations.filter((item) => folded(item.title).includes(wanted)).slice(0, 6);
}

/**
 * Busca en el servidor 150 ms después de la última tecla y descarta la respuesta de una búsqueda
 * vieja. `onResults` avisa que llegó una lista nueva.
 */
function usePaletteSearch(endpoint: string, query: string, onResults: () => void) {
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [results, setResults] = useState<PaletteResult[]>([]);
  const [searching, setSearching] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry vuelve a ejecutar una búsqueda idéntica por pedido explícito.
  useEffect(() => {
    if (query.trim().length < MIN_QUERY) {
      setResults([]);
      setSearching(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setFailed(false);
    setResults([]);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${endpoint}?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("search");
        const body = (await response.json()) as { results: PaletteResult[] };
        if (controller.signal.aborted) return;
        setResults(body.results);
        onResults();
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, endpoint, retry]);

  return { results, searching, failed, retry: () => setRetry(retry + 1) };
}

function PaletteItem({
  result,
  typeLabel,
  active,
  onNavigate,
  onHover,
}: {
  result: PaletteResult;
  typeLabel: string;
  active: boolean;
  onNavigate(): void;
  onHover(): void;
}) {
  return (
    <AppLink
      href={result.href}
      className={`flex items-center justify-between gap-3 rounded-control px-3 py-2 no-underline ${active ? "bg-relleno" : ""}`}
      onNavigate={onNavigate}
      onMouseEnter={onHover}
      aria-current={active ? "true" : undefined}
    >
      <span className="flex flex-col">
        <span className="font-semibold text-titulo">{result.title}</span>
        {result.subtitle ? (
          <span className="text-xs text-tinta-suave">{result.subtitle}</span>
        ) : null}
      </span>
      <span className="etiqueta-corta text-tinta-secundaria">{typeLabel}</span>
    </AppLink>
  );
}

// Paleta ⌘K (ADR-017, con el alcance de ADR-190): busca los destinos del actor en el navegador y lo
// demás en el servidor con pg_trgm, y navega con el teclado.
export function CommandPalette({ endpoint, labels, destinations = [] }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const base = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { results, searching, failed, retry } = usePaletteSearch(endpoint, query, () =>
    setActive(0),
  );
  const shown = [...matchDestinations(destinations, query), ...results];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        dialog.current?.showModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => Math.min(current + 1, Math.max(shown.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      const target = shown[active];
      if (target) {
        event.preventDefault();
        dialog.current?.close();
        router.push(target.href, {
          scroll: !preservePageScroll(
            target.href,
            window.location.pathname,
            window.location.origin,
          ),
        });
      }
    }
  }

  let status = shown[active]?.title ?? labels.empty;
  if (searching) status = t("T-1406");
  else if (failed) status = t("T-1407");
  else if (query.trim().length < MIN_QUERY) status = t("T-1408");

  return (
    <>
      <button
        type="button"
        data-shortcut="buscar"
        onClick={() => dialog.current?.showModal()}
        className="boton-secundario min-h-10 px-4 py-2 text-sm"
        aria-label={labels.open}
        aria-haspopup="dialog"
      >
        <SearchIcon size={18} className="md:hidden" />
        <span className="max-md:sr-only">{t("T-1405")}</span>
        <kbd className="hidden text-xs text-titulo lg:inline">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label={labels.open}
        className="m-auto w-[min(40rem,92vw)] rounded-tarjeta border border-superficie-borde bg-superficie p-0 text-tinta sombra-flota backdrop:bg-oe-navy/40"
        onClose={() => setQuery("")}
      >
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onInputKey}
              placeholder={labels.placeholder}
              aria-label={labels.placeholder}
              aria-describedby={`${base}-status`}
              autoFocus
              className="campo min-w-0 flex-1 px-3 py-2 text-cuerpo"
            />
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="boton-secundario min-h-10 px-3 py-1 text-sm"
            >
              {labels.close}
            </button>
          </div>
          <output id={`${base}-status`} className="text-sm text-tinta-suave">
            {status}
          </output>
          {failed ? (
            <button type="button" className="boton-secundario" onClick={retry}>
              {t("T-1409")}
            </button>
          ) : null}
          <ul
            className="flex max-h-80 list-none flex-col gap-1 overflow-y-auto p-0"
            aria-busy={searching}
          >
            {shown.map((result, index) => (
              <li key={`${result.type}-${result.id}`}>
                <PaletteItem
                  result={result}
                  typeLabel={labels.types[result.type] ?? result.type}
                  active={index === active}
                  onNavigate={() => dialog.current?.close()}
                  onHover={() => setActive(index)}
                />
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
