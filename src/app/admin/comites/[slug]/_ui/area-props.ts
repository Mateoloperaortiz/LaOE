import type { CommitteeAccess } from "@/app/_authz/committee";
import type { SearchParams } from "@/app/_lib/search";
import type { TermRow } from "@/modules/terms";

/** Lo que recibe cada área: el comité con lo que puede el actor, el término y la URL. */
export type AreaProps = {
  access: CommitteeAccess;
  term: TermRow | null;
  search: SearchParams;
};
