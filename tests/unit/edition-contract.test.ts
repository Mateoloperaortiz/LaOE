import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { contractUploadExpires } from "@/domain-events/finance";
import { archiveReviewFile } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

const storage = vi.hoisted(() => ({ headObject: vi.fn(), getObject: vi.fn(), putObject: vi.fn() }));
vi.mock("@/shared/adapters/storage", () => storage);

describe("Contratos de edición, tres PDF privados", () => {
  beforeEach(() => vi.clearAllMocks());
  it("rechaza por contenido un archivo con extensión PDF y hash correcto, sin cambiar la regla del comité", async () => {
    const bytes = Buffer.from("no es un PDF");
    const digest = createHash("sha256").update(bytes).digest("hex");
    storage.headObject.mockResolvedValue({
      byteSize: bytes.length,
      contentType: "application/octet-stream",
    });
    storage.getObject.mockResolvedValue(bytes);
    await expect(
      archiveReviewFile("respaldo.pdf", "destino", digest, t("T-5973"), "pdf"),
    ).rejects.toThrow(DomainError);
    expect(storage.putObject).not.toHaveBeenCalled();
    await archiveReviewFile("origen", "destino", digest, t("T-5174"));
    expect(storage.putObject).toHaveBeenCalledWith("destino", bytes, "application/octet-stream");
  });
  it("la validación PDF comprueba también el hash de los mismos bytes que archiva", async () => {
    const bytes = Buffer.from("%PDF-1.7\nprueba\n%%EOF");
    const digest = createHash("sha256").update(bytes).digest("hex");
    storage.headObject.mockResolvedValue({
      byteSize: bytes.length,
      contentType: "application/octet-stream",
    });
    storage.getObject.mockResolvedValue(bytes);
    await expect(
      archiveReviewFile("archivo", "destino", "c".repeat(64), t("T-5973"), "pdf"),
    ).rejects.toThrow(t("T-5973"));
    expect(storage.putObject).not.toHaveBeenCalled();
    await archiveReviewFile("archivo", "destino", digest, t("T-5973"), "pdf");
    expect(storage.putObject).toHaveBeenCalledWith("destino", bytes, "application/octet-stream");
  });
  it("la limpieza acepta subidas de comité o de edición, nunca copias archivadas", () => {
    const id = "a".repeat(24);
    const path = `${id}/${id}/${id}/legal/${"c".repeat(64)}/${id}`;
    for (const prefix of ["contracts/incoming/", "contracts/incoming/editions/"])
      expect(() => contractUploadExpires.schema.parse({ key: prefix + path })).not.toThrow();
    for (const prefix of ["contracts/files/", "contracts/incoming/../"])
      expect(() => contractUploadExpires.schema.parse({ key: prefix + path })).toThrow();
  });
});
