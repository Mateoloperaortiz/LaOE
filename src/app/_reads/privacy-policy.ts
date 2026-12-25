import "server-only";
import { findPublicPage } from "@/modules/content";
import { getPrivacyPolicyState } from "@/modules/system";

/** La política que se puede autorizar: `page` es `null` si está pendiente, sin publicar o vacía. */
export async function loadPublishedPolicy() {
  const [policy, page] = await Promise.all([getPrivacyPolicyState(), findPublicPage("privacidad")]);
  const published = policy.ready && page?.status === "PUBLISHED" && page.body.trim();
  return { version: policy.version, page: published ? page : null };
}
