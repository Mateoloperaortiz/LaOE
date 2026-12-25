import { sha256Hex } from "@/shared/lib/sha256";

// La URL de retorno guarda posiciones, nunca correos. La huella impide que una posición
// seleccione otra persona si alguien modifica el mapeo durante la verificación por OTP.
type Proposal = { email: string; committeeId: string };

export function jobUrl(jobId: string, extra: Record<string, string> = {}): string {
  return `/admin/personas/importar?${new URLSearchParams({ job: jobId, ...extra })}`;
}

export function proposalSelectionVersion(proposals: readonly Proposal[]): string {
  return sha256Hex(JSON.stringify(proposals.map((item) => [item.email, item.committeeId])));
}

export function parseProposalIndexes(value: string): number[] {
  return [
    ...new Set(
      value
        .split(",")
        .filter((item) => /^(0|[1-9]\d*)$/.test(item))
        .map(Number),
    ),
  ].filter((index) => Number.isSafeInteger(index));
}
