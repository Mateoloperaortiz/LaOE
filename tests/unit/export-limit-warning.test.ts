import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { segmentsResource } from "@/modules/people/admin";
import { exportLimitWarning } from "@/shared/admin-kit/export-limit";
import { ResourceTable } from "@/shared/admin-kit/ResourceTable";
import { EXPORT_ROW_LIMIT } from "@/shared/admin-kit/types";
import { t } from "@/shared/copy";

// El aviso de que un CSV sale recortado, fuera del listado del kit (ADR-121).

const over = EXPORT_ROW_LIMIT + 1;

function exportCell(count: number) {
  const column = segmentsResource.columns.find((item) => item.key === "export");
  if (!column) {
    throw new Error("el recurso de segmentos no tiene la columna del exporte");
  }
  return column.render({ id: "segmento-sintetico", count } as never);
}

describe("exportLimitWarning", () => {
  it("avisa con el tope y el total cuando el CSV no cabe entero, y calla cuando cabe", () => {
    expect(exportLimitWarning(over)).toBe(t("T-3249", { n: EXPORT_ROW_LIMIT, total: over }));
    expect(exportLimitWarning(EXPORT_ROW_LIMIT)).toBeNull();
    expect(exportLimitWarning(0)).toBeNull();
  });
});

describe("el enlace de exporte de un segmento", () => {
  it("lleva el aviso al lado cuando el segmento tiene más personas que el tope", () => {
    expect(exportCell(over)).toEqual({
      text: t("T-472"),
      href: "/api/export/personas?segmento=segmento-sintetico&pantalla=%2Fadmin%2Fsegmentos",
      note: t("T-3249", { n: EXPORT_ROW_LIMIT, total: over }),
    });
  });

  it("no lleva aviso cuando el segmento cabe entero", () => {
    expect(exportCell(EXPORT_ROW_LIMIT)).toEqual({
      text: t("T-472"),
      href: "/api/export/personas?segmento=segmento-sintetico&pantalla=%2Fadmin%2Fsegmentos",
    });
  });

  it("la tabla del kit pinta la nota de una celda con enlace debajo del enlace", () => {
    const note = t("T-3249", { n: EXPORT_ROW_LIMIT, total: over });
    const html = renderToStaticMarkup(
      ResourceTable({
        columns: [
          {
            key: "export",
            label: "Exporte",
            render: () => ({ text: "Exportar", href: "/api/export/personas", note }),
          },
        ],
        rows: [{ id: "fila-sintetica" }],
        labels: { edit: "", empty: "" },
      }),
    );
    expect(html).toContain("Exportar</a>");
    expect(html).toContain(note.replace(/&/g, "&amp;"));
  });
});
