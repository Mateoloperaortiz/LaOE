import {
  ASSEMBLY_POLL_STATUSES,
  buildLiveData,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  listPolls,
  type OccasionListRow,
} from "@/modules/participation";
import { attendanceCell } from "@/modules/participation/admin";
import { tLabels } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import type { ConsoleLive } from "@/shared/lib/mobile-logistics";
import { dots } from "./model";

export async function occasionLive(row: OccasionListRow): Promise<ConsoleLive> {
  const [snapshot, polls] = await Promise.all([
    buildLiveData(row),
    row.kind === "ASSEMBLY" ? listPolls(row.id, { includeDrafts: true }) : [],
  ]);
  const counters = ["APPROVED", "PENDING", "REJECTED", "CANCELLED"] as const;
  const counterLabels = tLabels("T-585", counters);
  const statuses = tLabels("T-597", CHECK_IN_STATUSES);
  const sources = tLabels("T-596", CHECK_IN_SOURCES);
  const pollStatuses = tLabels("T-4999", ASSEMBLY_POLL_STATUSES);
  return {
    generatedAt: snapshot.generatedAt,
    link: snapshot.link,
    code: snapshot.code,
    counts: counters.map((key) => ({
      label: counterLabels[key],
      value: snapshot.counts[key],
    })),
    recent: snapshot.recent.map((s) => ({
      id: s.id,
      name: s.name,
      detail: dots(
        formatTime(new Date(s.at)),
        sources[s.source],
        statuses[s.status],
        s.attendanceExtent && attendanceCell(s),
      ),
    })),
    polls: polls.map((p) => ({
      id: p.id,
      question: p.question,
      status: p.status,
      statusLabel: pollStatuses[p.status],
      voters: p.voters,
      secret: p.secret,
      options: p.options,
      results: p.results,
    })),
  };
}
