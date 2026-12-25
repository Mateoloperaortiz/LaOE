import { issueGoogleSaveUrl } from "@/modules/wallet";
import { NO_STORE } from "../../_lib/json-route";
import { deliverCarnet } from "../deliver";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return deliverCarnet("GOOGLE", async (personId) => {
    const location = await issueGoogleSaveUrl(personId);
    return new Response(null, { status: 302, headers: { ...NO_STORE, location } });
  });
}
