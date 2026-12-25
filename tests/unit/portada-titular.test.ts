import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PublicEdition } from "@/modules/events";
import { t, tList } from "@/shared/copy";

// ADR-189: el titular de la portada se dibuja distinto en cada momento. Aquí se dibuja cada uno con
// datos sintéticos y se lee lo que ve el visitante: el título, la acción y el sello.

// Se conservan las piezas reales; se evita cargar next/font desde el barrel de marca.
vi.mock("@/shared/brand", async () => {
  const { Elemento } = await import("@/shared/brand/Elemento");
  const { TituloAcentuado } = await import("@/shared/brand/TituloAcentuado");
  return { Elemento, TituloAcentuado };
});
// Las fechas se escriben en la zona de la app.
vi.mock("@/env", () => ({ getEnv: () => ({ APP_TIMEZONE: "America/Bogota" }) }));
vi.mock("@/modules/content", () => ({
  MediaImage: ({ alt }: { alt: string }) => createElement("img", { alt }),
}));

const { HomeHero: PortadaTitular } = await import("@/app/(public)/_ui/PortadaTitular");

const nextEdition = {
  id: "edicion-sintetica",
  slug: "sintetica",
  name: "Edición sintética",
  startsAt: new Date("2026-03-12T23:00:00Z"),
  endsAt: null,
  location: "Lugar sintético",
  event: { slug: "evento-sintetico", name: "Evento sintético" },
} as unknown as PublicEdition;

function draw(props: Parameters<typeof PortadaTitular>[0]): string {
  return renderToStaticMarkup(createElement(PortadaTitular, props));
}

/** El texto de la primera etiqueta que abre con `opening` (por ejemplo `h1` o `p class="x"`). */
function text(html: string, opening: string): string {
  const tag = opening.split(" ")[0];
  const match = html.match(new RegExp(`<${opening}[^>]*>(.*?)</${tag}>`, "s"));
  return (match?.[1] ?? "")
    .replace(/<br\/?>/g, " ")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

describe("PortadaTitular", () => {
  it("con la convocatoria abierta invita a postularse y dice hasta cuándo", () => {
    const html = draw({
      moment: { kind: "convocatoria" },
      admission: { slug: "admision-sintetica", closesAt: new Date("2026-03-20T23:00:00Z") },
      nextEdition: nextEdition,
      nextCover: null,
    });
    expect(text(html, "h1")).toBe(t("T-025"));
    expect(html).toContain('href="/f/admision-sintetica"');
    expect(html).toContain(t("T-027"));
    const [open] = tList("T-5034").map((part) => part.split(" {")[0]);
    expect(html).toContain(open);
    expect(html).toContain("20 de marzo de 2026");
  });

  it("sin fecha de cierre no promete una", () => {
    const html = draw({
      moment: { kind: "convocatoria" },
      admission: { slug: "admision-sintetica", closesAt: null },
      nextEdition: null,
      nextCover: null,
    });
    const [, closesAt] = tList("T-5034");
    expect(html).not.toContain(closesAt.split(" {")[0]);
  });

  it("en semana de evento el titular es la edición, con su enlace y cuánto falta", () => {
    const [missing, diasEafit, missingOne, day, isDay, today] = tList("T-5036");
    const html = draw({
      moment: { kind: "evento", days: 3 },
      admission: null,
      nextEdition: nextEdition,
      nextCover: null,
    });
    expect(text(html, "h1")).toBe("Edición sintética");
    expect(html).toContain('href="/eventos/evento-sintetico/sintetica"');
    expect(html).toContain(tList("T-5035")[0]);
    expect(text(html, 'p class="portal-afiche-fecha"')).toBe("12 de marzo");
    expect(text(html, 'p class="portal-sello-redondo"')).toBe(`${missing} 3 ${diasEafit}`);

    const tomorrow = draw({
      moment: { kind: "evento", days: 1 },
      admission: null,
      nextEdition: nextEdition,
      nextCover: null,
    });
    expect(text(tomorrow, 'p class="portal-sello-redondo"')).toBe(`${missingOne} 1 ${day}`);
    const now = draw({
      moment: { kind: "evento", days: 0 },
      admission: null,
      nextEdition: nextEdition,
      nextCover: null,
    });
    expect(text(now, 'p class="portal-sello-redondo"')).toBe(`${isDay} ${today}`);
  });

  it("el resto del semestre muestra el lema y lleva a cómo unirse", () => {
    const html = draw({
      moment: { kind: "semestre" },
      admission: null,
      nextEdition: nextEdition,
      nextCover: null,
    });
    expect(text(html, "h1")).toBe(t("T-002"));
    expect(html).toContain('href="/unirse"');
    expect(html).toContain(t("T-1543"));
    expect(html).not.toContain(t("T-027"));
  });
});
