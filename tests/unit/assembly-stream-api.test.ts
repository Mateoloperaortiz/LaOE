import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  membershipStatus: "ACTIVE",
  access: "MEMBER",
  isAdmin: true,
  permissions: [],
  recentStepUpAt: null,
};
const MEMBER = { ...OPERATOR, personId: "miembro1", isAdmin: false };
const ALUMNI = {
  ...MEMBER,
  personId: "egresado1",
  membershipStatus: "INACTIVE",
  access: "ALUMNI",
};

const DRAFT_POLL = {
  id: "poll-draft",
  occasionId: OCCASION.id,
  question: "Borrador interno",
  options: ["A", "B"],
  secret: false,
  status: "DRAFT",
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
  status: "OPEN",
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

// Cancelar el lector no detiene el flujo: solo el aborto del request deja de releer cada 2 s, y una
// relectura tardía contaría como llamada de la prueba siguiente.
let request = new AbortController();

function call(query = ""): Promise<Response> {
  const url = `https://oe.example/api/asambleas/${OCCASION.id}/vivo${query}`;
  return GET(new Request(url, { signal: request.signal }), {
    params: Promise.resolve({ id: OCCASION.id }),
  });
}

describe("flujo SSE de asambleas (/api/asambleas/[id]/vivo)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    request = new AbortController();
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
  afterEach(() => request.abort());

  it("en la vista de miembro, quien opera también conserva su estado de «ya votó» y no recibe borradores", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call();
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPollsForMember).toHaveBeenCalledWith(OPERATOR.personId, OCCASION.id);
    expect(payload).toEqual([{ ...OPEN_POLL, voted: true }]);
  });

  it("en el proyector (?vista=proyector) solo salen abiertas y cerradas, nunca borradores", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call("?vista=proyector");
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPolls).toHaveBeenCalledWith(OCCASION.id);
    expect(payload).toEqual([OPEN_POLL]);
  });

  it("en la consola (?vista=consola) quien opera ve también los borradores, y un miembro sin permiso recibe 403", async () => {
    mocks.getActor.mockResolvedValue(OPERATOR);
    mocks.canOperateOccasion.mockResolvedValue(true);

    const response = await call("?vista=consola");
    expect(response.status).toBe(200);
    const payload = await readFirstEvent(response);

    expect(mocks.listPolls).toHaveBeenCalledWith(OCCASION.id, { includeDrafts: true });
    expect(payload).toEqual([DRAFT_POLL, OPEN_POLL]);

    mocks.getActor.mockResolvedValue(MEMBER);
    mocks.canOperateOccasion.mockResolvedValue(false);
    expect((await call("?vista=consola")).status).toBe(403);
    expect((await call("?vista=proyector")).status).toBe(403);
  });

  it("un egresado no alcanza el flujo de asambleas (ADR-184 regla 4)", async () => {
    mocks.getActor.mockResolvedValue(ALUMNI);
    mocks.canOperateOccasion.mockResolvedValue(false);

    expect((await call()).status).toBe(403);
    expect((await call("?vista=proyector")).status).toBe(403);
    expect((await call("?vista=consola")).status).toBe(403);
    expect(mocks.listPolls).not.toHaveBeenCalled();
    expect(mocks.listPollsForMember).not.toHaveBeenCalled();
  });
});
