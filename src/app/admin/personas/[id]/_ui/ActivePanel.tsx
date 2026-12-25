import type { CurrentCommittees, Person360, TagRow } from "@/modules/people";
import type { TermRow } from "@/modules/terms";
import {
  AdmitPanel,
  AppointmentPanel,
  AwardPanel,
  CommitteesPanel,
  EndPanel,
  ProbationPanel,
  ReactivatePanel,
  StatusPanel,
} from "./MembershipPanels";
import type { PanelFrame } from "./PersonPanel";
import { AnonymizePanel, EditPanel, NotePanel, TagsPanel, TaskPanel } from "./PersonPanels";
import { liveMembership } from "./person";

type Props = {
  action: string;
  frame: PanelFrame;
  data: Person360;
  currentCommittees: CurrentCommittees;
  terms: TermRow[];
  /** El término que pide la URL, si existe. */
  term: TermRow | undefined;
  tags: TagRow[];
  noteId: string;
  policyReady: boolean;
};

/** El panel lateral que pide `accion`, o nada si no aplica a esta persona. */
export function ActivePanel({
  action,
  frame,
  data,
  currentCommittees,
  terms,
  term,
  tags,
  noteId,
  policyReady,
}: Props) {
  const { person, membership } = data;
  const live = liveMembership(data);
  switch (action) {
    case "editar":
      return <EditPanel frame={frame} person={person} />;
    case "estado":
      return live && <StatusPanel frame={frame} status={live.status} />;
    case "baja":
      return live && <EndPanel frame={frame} person={person} policyReady={policyReady} />;
    case "reactivar":
      return membership && !live && <ReactivatePanel frame={frame} person={person} />;
    case "anonimizar":
      return (
        person.deletionRequestedAt &&
        !person.anonymizedAt && (
          <AnonymizePanel frame={frame} person={person} requestedAt={person.deletionRequestedAt} />
        )
      );
    case "alta":
      return (
        !membership &&
        person.kind === "STUDENT" && (
          <AdmitPanel
            frame={frame}
            person={person}
            currentCommittees={currentCommittees}
            policyReady={policyReady}
          />
        )
      );
    case "comites":
      return (
        currentCommittees.term && (
          <CommitteesPanel
            frame={frame}
            currentCommittees={currentCommittees}
            term={currentCommittees.term}
          />
        )
      );
    case "condicion":
      return (
        live && (
          <ProbationPanel
            frame={frame}
            data={data}
            terms={terms}
            term={term ?? currentCommittees.term ?? terms[0] ?? null}
          />
        )
      );
    case "cargo":
      return <AppointmentPanel frame={frame} currentCommittees={currentCommittees} terms={terms} />;
    case "premio":
      return (
        live && <AwardPanel frame={frame} currentCommittees={currentCommittees} terms={terms} />
      );
    case "nota":
      return <NotePanel frame={frame} noteId={noteId} />;
    case "tarea":
      return <TaskPanel frame={frame} />;
    case "etiquetas":
      return <TagsPanel frame={frame} tagIds={tags.map((tag) => tag.id)} />;
    default:
      return null;
  }
}
