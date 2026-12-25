import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { tList } from "@/shared/copy";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "", className: "" }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/comites/teatro",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/shared/lib/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/dates")>()),
  formatDateTime: () => "13 sep 2026",
}));
vi.mock("@/app/admin/comites/[slug]/actions", () => ({
  createCommitteeAnnouncementAction: vi.fn(),
  publishCreativeAction: vi.fn(),
  updateProfileAction: vi.fn(),
}));

import { Comunicacion } from "@/app/admin/comites/[slug]/_ui/Comunicacion";

describe("Comunicación del comité sin verificación histórica de piezas (ADR-210)", () => {
  it("no ofrece formulario para verificar piezas externas anteriores a la migración ni conserva su texto en T-5186", () => {
    const now = new Date("2026-09-13T15:00:00Z");
    const html = renderToStaticMarkup(
      createElement(Comunicacion, {
        slug: "teatro",
        base: "/admin/comites/teatro",
        committee: {
          id: "com-1",
          slug: "teatro",
          name: "Teatro",
          presentation: "",
          contactUrl: "",
          logoKey: null,
          memberCount: 0,
        },
        announcements: [],
        directors: [{ id: "dir-1", name: "Dirección de prueba" }],
        pieces: [
          {
            id: "pieza-1",
            committeeId: "com-1",
            editionId: null,
            committeeName: "Teatro",
            title: "Afiche publicado",
            channel: "Instagram",
            marketingAssignmentId: null,
            marketingDirectorId: null,
            marketingTermId: null,
            channelVerified: false,
            caption: "Viernes a las dos",
            fileName: "afiche.png",
            digest: "a".repeat(64),
            status: "APPROVED",
            requestedAt: now,
            requestedById: "p-1",
            requestedByName: "Autor",
            decidedAt: now,
            decidedById: "p-2",
            decidedByName: "VP",
            decidedAs: "HOLDER",
            decisionNote: "",
            publishedAt: now,
            publishedById: "p-1",
            publishedByName: "Autor",
          },
        ],
        canBoard: true,
        canProfile: false,
        accion: "",
        error: "",
      }),
    );
    expect(html).not.toContain('name="director"');
    expect(html).not.toContain("Confirmar que se publicó en el feed");
    expect(tList("T-5186")).not.toContain("Confirmar que se publicó en el feed");
  });
});
