import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { adminNavGroups } from "@/app/admin/_kit/nav";
import { operationNavigation } from "@/app/admin/_kit/role-navigation";
import { memberActor } from "../factories/actor";

vi.mock("@/app/admin/_kit/nav", async (importOriginal) => {
  const nav = await importOriginal<typeof import("@/app/admin/_kit/nav")>();
  return { ...nav, adminNavGroups: vi.fn(nav.adminNavGroups) };
});

const groups = adminNavGroups();
const items = groups.flatMap((group) => group.items);

describe("navegación del área de administración", () => {
  it("cada destino tiene su página: un enlace del menú nunca lleva a un 404", () => {
    const missing = items
      .map((item) => item.href)
      .filter((href) => !existsSync(`src/app${href}/page.tsx`));
    expect(missing).toEqual([]);
  });

  it("cada destino aparece una sola vez, con etiqueta, y cada grupo tiene nombre", () => {
    const hrefs = items.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(items.filter((item) => item.label.trim() === "")).toEqual([]);
    expect(groups.filter((group) => group.label.trim() === "" || group.items.length === 0)).toEqual(
      [],
    );
  });

  it("son los diez espacios de ADR-159, en su orden y cada uno con su icono", () => {
    expect(groups.map((group) => group.icon)).toEqual([
      "people",
      "committees",
      "admission",
      "communication",
      "participation",
      "permanence",
      "finance",
      "macroevents",
      "board",
      "system",
    ]);
  });

  it("los destinos propios de los roles que no son ADMIN caen en algún grupo, menos los tres que hoy se pierden", () => {
    const roles: AdminAreaRoles = {
      actor: memberActor("persona"),
      isAdmin: false,
      isBoard: true,
      managesInventory: true,
      boardSeats: (["PRESIDENT", "VP_FINANCE", "VP_GH"] as const).map((seat) => ({
        seat,
        as: "HOLDER",
      })),
      operatesInventory: true,
      readsCapLog: true,
      isCafMember: true,
      leadsAthletic: true,
      currentTermId: "termino",
      ledCommittees: [],
      committees: [
        {
          committee: {
            id: "comite",
            slug: "un-comite",
            name: "Un comité",
            logoKey: null,
            isPublished: true,
            live: true,
          },
          capabilities: ["PERMANENCE"],
          isLeader: false,
        },
      ],
      ledGroups: [{ id: "un-grupo", name: "Un grupo", kind: "GAP", code: null }],
      evaluatedGroups: [{ id: "otro-grupo", name: "Otro grupo", kind: "GAP", code: null }],
      competitions: [true, false].map((operator) => ({
        competitionId: operator ? "operada" : "juzgada",
        slug: "the-games",
        name: "The Games",
        operator,
        judgeBaseIds: [],
      })),
      any: true,
    };
    const hrefs = () =>
      operationNavigation(roles).flatMap((group) => group.items.map((item) => item.href));
    const placed = hrefs();
    // Con un solo grupo que recibe todo `/admin` salen los destinos propios completos.
    vi.mocked(adminNavGroups).mockReturnValueOnce([
      { label: "Todo", icon: "system", items: [{ href: "/admin", label: "Todo" }] },
    ]);
    const own = hrefs();
    expect(own).toEqual(expect.arrayContaining(placed));
    expect(placed.length).toBeGreaterThan(0);
    // Ningún grupo del menú los cubre: quien los tiene no los ve. Al ubicarlos, salen de esta lista.
    expect(own.filter((href) => !placed.includes(href))).toEqual([
      "/admin/directorio-institucional",
      "/admin/pronosticos",
      "/admin/cap",
    ]);
  });
});
