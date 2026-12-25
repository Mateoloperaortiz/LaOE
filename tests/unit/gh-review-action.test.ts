import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveGhRubricAction } from "@/app/admin/avales/gh/actions";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

const auth = vi.hoisted(() => ({
  roles: vi.fn(),
  save: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/app/_authz/admin-area", () => ({ requireAdminAreaRoles: auth.roles }));
vi.mock("@/app/_lib/actor", () => ({
  actorContext: async (actor: { personId: string }) => ({ personId: actor.personId, ip: null }),
}));
vi.mock("@/modules/people", async () => {
  const { ghRubricInput } = await import("@/modules/people/domain/gh-review");
  return { ghRubricInput, saveGhReviewRubricAs: auth.save };
});
vi.mock("next/cache", () => ({ revalidatePath: auth.revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`redirect:${target}`);
  },
}));

const actor = { personId: "persona-sintetica" };
function form() {
  const data = new FormData();
  data.set("kind", "CANDIDACY");
  data.set("revision", "2");
  data.set("criteria", "Está el semestre\r\n\r\n Se indica el cargo");
  data.set("decision", "APPROVED");
  data.set("note", "Texto que no debe persistir");
  data.set("personId", "otra-persona");
  return data;
}

describe("Edición de la rúbrica desde Operación", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.roles.mockResolvedValue({ actor, boardSeats: [{ seat: "VP_GH", as: "HOLDER" }] });
  });
  it("no permite que ADMIN u otra vicepresidencia falsifiquen el cargo en el formulario", async () => {
    auth.roles.mockResolvedValue({
      actor,
      isAdmin: true,
      boardSeats: [{ seat: "VP_FINANCE", as: "HOLDER" }],
    });
    const data = form();
    data.set("seat", "VP_GH");
    await expect(saveGhRubricAction(data)).rejects.toThrow("redirect:/admin/avales");
    expect(auth.save).not.toHaveBeenCalled();
    expect(auth.revalidate).not.toHaveBeenCalled();
  });
  it("usa el actor de sesión y envía solo los criterios generales al comando", async () => {
    expect(await saveGhRubricAction(form())).toEqual({ error: null });
    expect(auth.save).toHaveBeenCalledWith(
      { ...actor, ip: null },
      { kind: "CANDIDACY", revision: 2, criteria: ["Está el semestre", "Se indica el cargo"] },
    );
    expect(auth.revalidate).toHaveBeenCalledWith("/admin/avales");
  });
  it("preserva la edición para corregir los datos o conciliar una revisión desactualizada", async () => {
    const bad = form();
    bad.set("criteria", "contacto@ensayo.example");
    expect(await saveGhRubricAction(bad)).toEqual({ error: t("T-5768") });
    expect(auth.save).not.toHaveBeenCalled();
    auth.save.mockRejectedValueOnce(new DomainError(t("T-5769")));
    expect(await saveGhRubricAction(form())).toEqual({ error: t("T-5769") });
    expect(auth.revalidate).not.toHaveBeenCalled();
  });
});
