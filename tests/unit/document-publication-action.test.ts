import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicationAction } from "@/app/admin/documentos/actions";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { ADMIN_SESSION, resolveActor } from "../helpers/admin-session";

const state = vi.hoisted(() => ({
  publish: vi.fn(),
  unpublish: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: state.revalidate }));
vi.mock("next/navigation", () => import("../helpers/next-navigation"));
vi.mock("@/modules/content", () => ({
  publishDocumentAs: state.publish,
  unpublishDocumentAs: state.unpublish,
  parseArticlesJson: vi.fn(),
  replaceArticlesAs: vi.fn(),
}));
// Se simula la sesión, no el guard: `requireAdminActor` corre de verdad, con su regla de licencia.
vi.mock("next/headers", () => import("../helpers/admin-session"));
vi.mock("@/modules/identity/domain/session", () => import("../helpers/admin-session"));

const documentId = "documentosintetico123";
// La action entrega al dominio quién ejecuta y desde dónde (ADR-082), no el actor de sesión.
const commandActor = { personId: ADMIN_SESSION.personId, ip: "203.0.113.7" };
function publication(checksum: string | null) {
  const form = new FormData();
  form.set("id", documentId);
  form.set("intent", "publish");
  if (checksum !== null) form.set("contentSha256", checksum);
  return publicationAction(form);
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveActor.mockResolvedValue(ADMIN_SESSION);
  state.publish.mockResolvedValue(undefined);
});

describe("huella revisada en la publicación administrativa", () => {
  it("el ADMIN en licencia no publica aunque conserve su concesión", async () => {
    resolveActor.mockResolvedValue({ ...ADMIN_SESSION, membershipStatus: "ON_LEAVE" });
    await expect(publication("a".repeat(64))).rejects.toThrow("redirect:/app");
    expect(state.publish).not.toHaveBeenCalled();
    expect(state.unpublish).not.toHaveBeenCalled();
    expect(state.revalidate).not.toHaveBeenCalled();
  });

  it.each([
    "",
    null,
  ])("el campo vacío o ausente (%s) exige ausencia de contenido; no omite la revisión", async (checksum) => {
    await expect(publication(checksum)).rejects.toThrow(
      `redirect:/admin/documentos/${documentId}?estado=publicado`,
    );
    expect(state.publish).toHaveBeenCalledWith(commandActor, documentId, null);
  });

  it("conserva la huella de contenido que se revisó", async () => {
    const checksum = "a".repeat(64);
    await expect(publication(checksum)).rejects.toThrow(
      `redirect:/admin/documentos/${documentId}?estado=publicado`,
    );
    expect(state.publish).toHaveBeenCalledWith(commandActor, documentId, checksum);
  });

  it("vuelve al documento con el error de revisión obsoleta", async () => {
    state.publish.mockRejectedValue(new DomainError(t("T-1304")));
    await expect(publication("")).rejects.toThrow(
      `redirect:/admin/documentos/${documentId}?${new URLSearchParams({ error: t("T-1304") })}`,
    );
    expect(state.revalidate).not.toHaveBeenCalled();
  });
});
