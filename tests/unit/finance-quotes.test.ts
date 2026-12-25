import { describe, expect, it } from "vitest";
import {
  quoteCheckDate,
  quoteState,
  quoteSupportUrl,
  supplierKey,
} from "@/modules/finance/domain/quote-rules";

describe("acompañamiento financiero (ADR-220)", () => {
  it.each([
    "https://teams.microsoft.com/l/file/abc123?tenantId=demo",
    "https://teams.cloud.microsoft/l/file/abc123",
    "https://synthetic.sharepoint.com/:x:/s/Finanzas/AbCd?e=123",
    "https://synthetic.sharepoint.com/sites/Finanzas/Evento%20y%20rubro/presupuesto.pdf",
    "https://teams.microsoft.com/l/file/abc?objectUrl=https%3A%2F%2Fsynthetic.sharepoint.com%2Fsites%2Ftest%2Fquote.pdf",
  ])("reconoce el archivo %s", (url) => expect(quoteSupportUrl(url)).toBe(url));
  it.each([
    "javascript:alert(1)",
    "http://teams.microsoft.com/l/file/example",
    "https://teams.microsoft.com:444/l/file/example",
    "https://user:pass@teams.microsoft.com/l/file/example",
    "https://teams.microsoft.com@invalid.example/l/file/example",
    "https://fake.sharepoint.com.invalid.example/sites/demo/x",
    "https://fake-sharepoint.com/sites/demo/x",
    "https://fake.sharepoint.com/sites/demo/redirect.aspx?url=x",
    "https://teams.microsoft.com/l/chat/example",
    "https://teams.microsoft.com/l/file/example?objectUrl=https://invalid.example/file",
    "https://teams.microsoft.com/l/file/abc?objectUrl=https://synthetic.sharepoint.com/sites/demo/redirect.aspx",
    "https://teams.microsoft.com/l/file/abc?objectUrl=https://synthetic.sharepoint.com/sites/demo/%2500.pdf",
    "https://teams.microsoft.com/l/file/%",
    `https://teams.microsoft.com/l/file/${"a".repeat(4096)}`,
  ])("rechaza enlaces ajenos al soporte", (url) => expect(quoteSupportUrl(url)).toBeNull());
  it("un visto sin ajustes no completa la revisión y una observación pide otra versión", () => {
    const caf = { role: "CAF", feedback: "REVIEWED" } as const;
    expect(quoteState([])).toBe("PENDING");
    expect(quoteState([caf, caf])).toBe("PENDING");
    expect(quoteState([caf, { role: "VP_FINANCE", feedback: "CHANGES" }])).toBe("CHANGES");
    expect(quoteState([caf, { role: "VP_FINANCE", feedback: "REVIEWED" }])).toBe("REVIEWED");
  });
  it("normaliza proveedores y calcula tres semanas civiles sin mover el evento", () => {
    expect(supplierKey("  Talleres  ÁRBOL ")).toBe("talleres arbol");
    expect(quoteCheckDate("2027-01-08").toISOString().slice(0, 10)).toBe("2026-12-18");
  });
});
