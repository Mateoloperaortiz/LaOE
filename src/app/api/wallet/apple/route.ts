import { buildApplePass } from "@/modules/wallet";
import { NO_STORE } from "../../_lib/json-route";
import { deliverCarnet } from "../deliver";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return deliverCarnet("APPLE", async (personId) => {
    const pass = await buildApplePass(personId);
    return new Response(new Uint8Array(pass), {
      headers: {
        ...NO_STORE,
        "content-type": "application/vnd.apple.pkpass",
        "content-disposition": 'attachment; filename="carnet-oe.pkpass"',
      },
    });
  });
}
