import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { hasMarkdownImage } from "@/shared/lib/markdown";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/cartelera" }));

import { Markdown } from "@/shared/ui/Markdown";

const render = (source: string) => renderToStaticMarkup(createElement(Markdown, { source }));

describe("validador de imágenes en Markdown compartido con la cartelera", () => {
  it.each([
    ["imagen en línea", "![Afiche](/api/media/archivo)"],
    ["imagen en una nota al pie GFM", "Ver detalles[^1].\n\n[^1]: ![Afiche](/api/media/archivo)"],
    [
      "imagen por referencia en una nota al pie GFM",
      "Ver detalles[^1].\n\n[^1]: ![Afiche][arte]\n\n[arte]: /api/media/archivo",
    ],
    ["imagen por referencia completa", "![Afiche][arte]\n\n[arte]: /api/media/archivo"],
    ["imagen por referencia colapsada", "![arte][]\n\n[arte]: /api/media/archivo"],
    ["imagen por referencia abreviada", "![arte]\n\n[arte]: /api/media/archivo"],
    ["imagen dentro de tabla GFM", "| ![Tabla](/api/media/archivo) |\n| --- |\n| ok |"],
    ["imagen tachada GFM", "~~![Tachado](/api/media/archivo)~~"],
    ["imagen dentro de enlace", "[![Afiche](/api/media/archivo)](/app)"],
  ])("rechaza lo que la cartelera pintaría como imagen: %s", (_, source) => {
    expect(render(source)).toContain("<img");
    expect(hasMarkdownImage(source)).toBe(true);
  });

  it.each([
    ["etiqueta img", '<img src="/api/media/archivo" alt="Afiche" />'],
    ["img dentro de un párrafo", 'Mira esto <img src="/api/media/archivo"> aquí'],
    ["img dentro de un bloque HTML", '<div><IMG SRC="/api/media/archivo"></div>'],
    ["img después de un comentario HTML", '<!-- nota --><img src="/api/media/archivo" />'],
    ["svg incrustado", "<svg><rect width='10' height='10' /></svg>"],
    ["picture incrustado", '<picture><source srcSet="/api/media/archivo" /></picture>'],
  ])("rechaza HTML de imagen en línea y la cartelera también lo descarta: %s", (_, source) => {
    expect(hasMarkdownImage(source)).toBe(true);
    expect(render(source)).not.toContain("<img");
    expect(render(source)).not.toContain("<svg");
    expect(render(source)).not.toContain("<picture");
  });

  it.each([
    ["texto corriente con exclamación", "¡Nos vemos a las cuatro!"],
    ["enlace normal", "Revisa la [Agenda](/app/agenda)."],
    ["nota al pie solo de texto", "Ver detalles[^1].\n\n[^1]: Sin imágenes en la nota."],
    ["referencia sin definir", "![solo texto] y ![otro][sin-definir]"],
    ["exclamación escapada", "\\![No es imagen](/api/media/archivo)"],
    ["comentario HTML sin etiqueta viva", '<!-- <img src="/api/media/archivo" /> -->'],
    ["comparación con menor que", "Asisten 2 < 3 grupos."],
  ])("admite texto sin imágenes ni <img> al pintar: %s", (_, source) => {
    expect(hasMarkdownImage(source)).toBe(false);
    expect(render(source)).not.toContain("<img");
  });
});
