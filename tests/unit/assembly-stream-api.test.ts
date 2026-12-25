import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  canOperateOccasion: vi.fn(),
  getOccasion: vi.fn(),
  listPolls: vi.fn(),
  listPollsForMember: vi.fn(),
}));

vi.mock("@/modules/identity", () => ({ getActor: mocks.getActor }));
vi.mock("@/app/_authz/occasion", () => ({ canOperateOccasion: mocks.canOperateOccasion }));
vi.mock("@/modules/participation", () => ({
  getOccasion: mocks.getOccasion,
  listPolls: mocks.listPolls,
  listPollsForMember: mocks.listPollsForMember,
}));

import { GET } from "@/app/api/asambleas/[id]/vivo/route";

const OCCASION = { id: "asamblea123456", kind: "ASSEMBLY", committeeId: null, termId: "term1" };
const OPERATOR = {
  personId: "operador1",
  sessionId: "s1",
  email: "operador@eafit.edu.co",
  name: "Operador",
  firstName: "Operador",
  membershipStatus: "ACTIVE" as const,
  access: "MEMBER" as const,
  isAdmin: true,
  permissions: [],
  recentStepUpAt: null,
};
const MEMBER = { ...OPERATOR, personId: "miembro1", isAdmin: false };
const ALUMNI = {
  ...MEMBER,
  personId: "egresado1",
  membershipStatus: "INACTIVE" as const,
  access: "ALUMNI" as const,
};

const DRAFT_POLL = {
  id: "poll-draft",
  occasionId: OCCASION.id,
  question: "Borrador interno",
  options: ["A", "B"],
  secret: false,
  status: "DRAFT" as const,
  voters: 0,
  results: [
    { option: "A", votes: 0 },
    { option: "B", votes: 0 },
  ],
};
const OPEN_POLL = {
  id: "poll-open",
  occasionId: OCCASION.id,
  question: "¿Aprobamos el orden del día?",
  options: ["Sí", "No"],
  secret: false,
  status: "OPEN" as const,
  voters: 1,
  results: [
    { option: "Sí", votes: 1 },
    { option: "No", votes: 0 },
  ],
};

async function readFirstEvent(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("La respuesta SSE no trajo cuerpo");
  try {
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    const dataLine = text.split("\n").find((line) => line.startsWith("data: "));
    if (!dataLine) throw new Error(`Evento SSE inesperado: ${text}`);
    return JSON.parse(dataLine.slice("data: ".length));
  } finally {
    await reader.cancel();
  }
}

function call(path: string): Promise<Response> {
  const controller = new AbortController();
  return GET(new Request(`https://oe.example${path}`, { signal: controller.signal }), {
    params: Promise.resolve({ id: OCCASION.id }),
  });
}

describe("flujo SSE de asambleas (/api/asambleas/[id]/vivo)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOccasion.mockResolvedValue(OCCASION);
    mocks.listPolls.mockImplementation(
      async (_id: string, options?: { includeDrafts?: boolean }) =>
        options?.includeDrafts ? [DRAFT_POLL, OPEN_POLL] : [OPEN_POLL],
    );
    mocks.listPollsForMember.mockResolvedValue({
      present: true,
      polls: [{ ...OPEN_POLL, voted: true }],
    });
  });

  it("en la vista de miembro, quien opera también conserva su estado de «ya votó» y no recibe borradores", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call(`/api/asambleas/${OCCASION.id}/vivo`);
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPollsForMember).toHaveBeenCalledWith(OPERATOR.personId, OCCASION.id);
    expect(payload).toEqual([{ ...OPEN_POLL, voted: true }]);
  });

  it("en el proyector (?vista=proyector) solo salen abiertas y cerradas, nunca borradores", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call(`/api/asambleas/${OCCASION.id}/vivo?vista=proyector`);
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPolls).toHaveBeenCalledWith(OCCASION.id);
    expect(payload).toEqual([OPEN_POLL]);
  });

  it("en la consola (?vista=consola) quien opera ve también los borradores, y un miembro sin permiso recibe 403", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call(`/api/asambleas/${OCCASION.id}/vivo?vista=consola`);
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPolls).toHaveBeenCalledWith(OCCASION.id, { includeDrafts: true });
    expect(payload).toEqual([DRAFT_POLL, OPEN_POLL]);

    mocks.getActor.mockResolvedValue(MEMBER);
    mocks.canOperateOccasion.mockResolvedValue(false);
    expect((await call(`/api/asambleas/${OCCASION.id}/vivo?vista=consola`)).status).toBe(403);
    expect((await call(`/api/asambleas/${OCCASION.id}/vivo?vista=proyector`)).status).toBe(403);
  });

  it("un egresado no alcanza el flujo de asambleas (ADR-184 regla 4)", async () => {
    mocks.getActor.mockResolvedValue(ALUMNI);
    mocks.canOperateOccasion.mockResolvedValue(false);

    expect((await call(`/api/asambleas/${OCCASION.id}/vivo`)).status).toBe(403);
    expect((await call(`/api/asambleas/${OCCASION.id}/vivo?vista=proyector`)).status).toBe(403);
    expect((await call(`/api/asambleas/${OCCASION.id}/vivo?vista=consola`)).status).toBe(403);
    expect(mocks.listPolls).not.toHaveBeenCalled();
    expect(mocks.listPollsForMember).not.toHaveBeenCalled();
  });
});
