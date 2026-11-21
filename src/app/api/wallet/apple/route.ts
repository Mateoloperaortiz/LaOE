import { redirectFromDownload } from "@/app/_lib/download";
import { getActor } from "@/modules/identity";
import { buildApplePass, walletAvailability } from "@/modules/wallet";
import { logCarnetNotIssued } from "../not-issued";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };

export async function GET() {
  if (!walletAvailability().apple) return new Response(null, { status: 404, headers: noStore });
  const actor = await getActor();
  // El pase se pide desde el carnet (ADR-113, regla 10).
  if (!actor) return redirectFromDownload("SIGN_IN", "/app/carnet");
  if (actor.access !== "MEMBER") return new Response(null, { status: 403, headers: noStore });
  try {
    const pass = await buildApplePass(actor.personId);
    return new Response(new Uint8Array(pass), {
      headers: {
        ...noStore,
        "content-type": "application/vnd.apple.pkpass",
        "content-disposition": 'attachment; filename="carnet-oe.pkpass"',
      },
    });
  } catch (error) {
    logCarnetNotIssued("APPLE", error);
    return new Response(null, {
      status: 302,
      headers: { ...noStore, location: "/app/carnet?error=apple" },
    });
  }
}
