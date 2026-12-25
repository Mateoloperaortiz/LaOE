import type { CommitteeAccess } from "@/app/_authz/committee";
import type { SearchParams } from "@/app/_lib/search";
import type { TermRow } from "@/modules/terms";

export type AreaProps = {
  access: CommitteeAccess;
  term: TermRow | null;
  search: SearchParams;
};
