import { redirectFromDownload } from "@/app/_lib/download";
import { getActor } from "@/modules/identity";
import { type WalletPlatform, walletAvailability } from "@/modules/wallet";
import { NO_STORE } from "../_lib/json-route";
import { logCarnetNotIssued } from "./not-issued";

/** Entrega el carnet en una billetera; lo que no se pueda emitir vuelve al carnet con su aviso. */
export async function deliverCarnet(
  platform: WalletPlatform,
  issue: (personId: string) => Promise<Response>,
): Promise<Response> {
  const wallet = platform === "APPLE" ? "apple" : "google";
  if (!walletAvailability()[wallet]) return new Response(null, { status: 404, headers: NO_STORE });
  const actor = await getActor();
  // El pase se pide desde el carnet (ADR-113).
  if (!actor) return redirectFromDownload("SIGN_IN", "/app/carnet");
  if (actor.access !== "MEMBER") return new Response(null, { status: 403, headers: NO_STORE });
  try {
    return await issue(actor.personId);
  } catch (error) {
    logCarnetNotIssued(platform, error);
    return new Response(null, {
      status: 302,
      headers: { ...NO_STORE, location: `/app/carnet?error=${wallet}` },
    });
  }
}
