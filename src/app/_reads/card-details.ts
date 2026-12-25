import { recognitionBadges } from "@/app/_lib/recognition-badges";
import { listRecognitionsByPeople } from "@/modules/crm";
import { listFeaturedBadgesFor, loadGamificationSettings } from "@/modules/participation";
import { listTeamParticipations } from "@/modules/permanence";
import { t } from "@/shared/copy";

/** Los equipos y las insignias que la tarjeta de cada persona suma a su nombre y sus comités. */
export async function loadCardDetails(personIds: string[], termId: string | null) {
  const [teams, recognitions, { enabled }] = await Promise.all([
    termId ? listTeamParticipations(personIds, termId) : null,
    termId ? listRecognitionsByPeople(personIds, termId) : null,
    loadGamificationSettings(),
  ]);
  const featured = enabled ? await listFeaturedBadgesFor(personIds) : null;
  return (personId: string) => ({
    teams: (teams?.get(personId) ?? []).map((item) => item.label),
    recognitions: recognitionBadges(recognitions?.get(personId)),
    featuredBadges: (featured?.get(personId) ?? []).map(
      (item) => `${item.name} · ${t("T-2482", { nivel: item.level })}`,
    ),
  });
}
