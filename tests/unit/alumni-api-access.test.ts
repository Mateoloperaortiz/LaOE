import { beforeEach, describe, expect, it, vi } from "vitest";

// Egresados con acceso (ADR-184 regla 4): las rutas de API de pantallas exclusivas de miembros
// (normativa, carnet/billeteras y evidencias de retos) rechazan a un egresado con 403 sin tocar
// lecturas ni efectos del dominio, mientras un miembro las sigue abriendo igual.

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  resolveDocumentRedirect: vi.fn(),
  resolveEvidenceRedirect: vi.fn(),
  buildApplePass: vi.fn(),
  issueGoogleSaveUrl: vi.fn(),
  walletAvailability: vi.fn(),
}));

vi.mock("@/env", () => ({ getEnv: () => ({ APP_URL: "https://oe-sintetica.example" }) }));
vi.mock("@/modules/identity", () => ({ getActor: mocks.getActor }));
vi.mock("@/modules/content", () => ({ resolveDocumentRedirect: mocks.resolveDocumentRedirect }));
vi.mock("@/modules/participation", () => ({
  resolveEvidenceRedirect: mocks.resolveEvidenceRedirect,
}));
vi.mock("@/modules/wallet", () => ({
  buildApplePass: mocks.buildApplePass,
  issueGoogleSaveUrl: mocks.issueGoogleSaveUrl,
  walletAvailability: mocks.walletAvailability,
}));

import { GET as documentPdf } from "@/app/api/documentos/[id]/pdf/route";
import { GET as evidenceFile } from "@/app/api/retos/evidencia/[id]/route";
import { GET as appleWallet } from "@/app/api/wallet/apple/route";
import { GET as googleWallet } from "@/app/api/wallet/google/route";

const ALUMNI = {
  personId: "egresado1",
  sessionId: "s1",
  email: "egresado@eafit.edu.co",
  name: "Egresado",
  firstName: "Egresado",
  membershipStatus: "INACTIVE" as const,
  access: "ALUMNI" as const,
  isAdmin: false,
  permissions: [],
  recentStepUpAt: null,
};

const MEMBER = {
  ...ALUMNI,
  personId: "miembro1",
  email: "miembro@eafit.edu.co",
  membershipStatus: "ACTIVE" as const,
  access: "MEMBER" as const,
};

const DOC_ID = "documentosintetico1";
const FILE_ID = "evidenciasintetica1";

describe("rutas de API solo de miembros frente a egresados (ADR-184)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.walletAvailability.mockReturnValue({ apple: true, google: true });
    mocks.resolveDocumentRedirect.mockResolvedValue({
      status: 302,
      url: "https://bucket.example/doc.pdf",
      cacheControl: "private, no-store",
    });
    mocks.resolveEvidenceRedirect.mockResolvedValue({
      status: 302,
      url: "https://bucket.example/ev.webp",
      cacheControl: "private, no-store",
    });
    mocks.buildApplePass.mockResolvedValue(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    mocks.issueGoogleSaveUrl.mockResolvedValue("https://pay.google.com/gp/v/save/token");
  });

  it("un egresado recibe 403 en el PDF de normativa sin consultar el documento", async () => {
    mocks.getActor.mockResolvedValue(ALUMNI);
    const response = await documentPdf(
      new Request(`https://oe.example/api/documentos/${DOC_ID}/pdf`),
      { params: Promise.resolve({ id: DOC_ID }) },
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.resolveDocumentRedirect).not.toHaveBeenCalled();

    mocks.getActor.mockResolvedValue(MEMBER);
    const ok = await documentPdf(new Request(`https://oe.example/api/documentos/${DOC_ID}/pdf`), {
      params: Promise.resolve({ id: DOC_ID }),
    });
    expect(ok.status).toBe(302);
  });

  it("un egresado recibe 403 en las rutas de billetera sin crear credenciales ni pases", async () => {
    mocks.getActor.mockResolvedValue(ALUMNI);
    const apple = await appleWallet();
    const google = await googleWallet();
    expect(apple.status).toBe(403);
    expect(apple.headers.get("cache-control")).toBe("no-store");
    expect(google.status).toBe(403);
    expect(google.headers.get("cache-control")).toBe("no-store");
    expect(mocks.buildApplePass).not.toHaveBeenCalled();
    expect(mocks.issueGoogleSaveUrl).not.toHaveBeenCalled();

    mocks.getActor.mockResolvedValue(MEMBER);
    expect((await appleWallet()).status).toBe(200);
    expect((await googleWallet()).status).toBe(302);
  });

  it("un egresado recibe 403 en la entrega de evidencias de retos sin abrir el archivo", async () => {
    mocks.getActor.mockResolvedValue(ALUMNI);
    const response = await evidenceFile(
      new Request(`https://oe.example/api/retos/evidencia/${FILE_ID}`),
      { params: Promise.resolve({ id: FILE_ID }) },
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.resolveEvidenceRedirect).not.toHaveBeenCalled();

    mocks.getActor.mockResolvedValue(MEMBER);
    const ok = await evidenceFile(
      new Request(`https://oe.example/api/retos/evidencia/${FILE_ID}`),
      { params: Promise.resolve({ id: FILE_ID }) },
    );
    expect(ok.status).toBe(302);
  });
});
