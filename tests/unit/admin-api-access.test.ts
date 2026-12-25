import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminActor, memberActor } from "../factories/actor";

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  prepareDocumentUpload: vi.fn(),
  confirmDocumentAs: vi.fn(),
  createRosterPreviewAs: vi.fn(),
}));

vi.mock("@/app/_lib/actor", () => ({
  actorContext: async ({ personId }: { personId: string }) => ({ personId, ip: null }),
}));
vi.mock("@/modules/identity", () => ({ getActor: mocks.getActor }));
vi.mock("@/modules/content", async () => {
  const { z } = await import("zod");
  return {
    prepareDocumentSchema: z.object({}),
    confirmDocumentSchema: z.object({}),
    prepareDocumentUpload: mocks.prepareDocumentUpload,
    confirmDocumentAs: mocks.confirmDocumentAs,
  };
});
vi.mock("@/modules/people", () => ({
  createRosterPreviewAs: mocks.createRosterPreviewAs,
  ROSTER_MAX_BYTES: 1_000,
}));

import { POST as importRoster } from "@/app/api/admin/importaciones/roster/route";
import { POST as confirmDocument } from "@/app/api/documentos/confirm/route";
import { POST as presignDocument } from "@/app/api/documentos/presign/route";

function rosterForm(): FormData {
  const form = new FormData();
  form.set("file", new File(["correo\n"], "roster.csv", { type: "text/csv" }));
  form.set("termId", "termino-de-prueba");
  return form;
}

const ROUTES = [
  {
    name: "pedir la subida de un PDF",
    post: presignDocument,
    body: () => "{}",
    command: mocks.prepareDocumentUpload,
  },
  {
    name: "confirmar un PDF",
    post: confirmDocument,
    body: () => "{}",
    command: mocks.confirmDocumentAs,
  },
  {
    name: "cargar el roster",
    post: importRoster,
    body: rosterForm,
    command: mocks.createRosterPreviewAs,
  },
];

describe.each(ROUTES)("$name es solo de ADMIN (ADR-034)", ({ post, body, command }) => {
  const send = () => post(new Request("https://oe.example/api", { method: "POST", body: body() }));

  beforeEach(() => {
    vi.clearAllMocks();
    command.mockResolvedValue({ id: "hecho" });
  });

  it.each([
    { who: "sin sesión", actor: null, status: 401 },
    { who: "un miembro", actor: memberActor("miembro-de-prueba"), status: 403 },
  ])("$who recibe $status y el comando no corre", async ({ actor, status }) => {
    mocks.getActor.mockResolvedValue(actor);
    expect((await send()).status).toBe(status);
    expect(command).not.toHaveBeenCalled();
  });

  it("ADMIN llega al comando", async () => {
    mocks.getActor.mockResolvedValue(adminActor("admin-de-prueba"));
    const response = await send();
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({ id: "hecho" });
    expect(command).toHaveBeenCalledOnce();
  });
});
