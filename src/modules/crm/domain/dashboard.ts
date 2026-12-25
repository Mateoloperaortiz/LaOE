import { type BoardSummary, listBoardSummaries } from "./boards";
import { type CallListRow, listOpenCalls } from "./calls";
import { countPendingRequests } from "./request-reads";
import { listTasks, type TaskRow } from "./tasks";

// Solo lo que `crm` sabe de los pendientes: las respuestas recientes, las ocasiones abiertas y las
// alertas de sistema las compone `src/app` (ADR-037).

interface AdminDashboard {
  /** Tareas abiertas asignadas al actor. */
  myTasks: { rows: TaskRow[]; total: number };
  /** Tareas abiertas y vencidas de todo el equipo. */
  overdueTasks: { rows: TaskRow[]; total: number };
  pendingRequests: number;
  /** Pipelines sin archivar con sus tarjetas abiertas por etapa. */
  boards: BoardSummary[];
  openCalls: CallListRow[];
}

const DASHBOARD_ROWS = 6;

export async function dashboardForAdmin(
  actorId: string,
  termId: string | null,
  now = new Date(),
): Promise<AdminDashboard> {
  const [myTasks, overdueTasks, pendingRequests, boards, openCalls] = await Promise.all([
    listTasks({
      q: "",
      status: "OPEN",
      assignee: "mine",
      actorId,
      page: 1,
      pageSize: DASHBOARD_ROWS,
    }),
    listTasks({ q: "", overdue: true, page: 1, pageSize: DASHBOARD_ROWS }),
    countPendingRequests(),
    listBoardSummaries(),
    termId ? listOpenCalls(termId, now) : [],
  ]);
  return { myTasks, overdueTasks, pendingRequests, boards, openCalls };
}
