// API pública del módulo events: lo que otros módulos y src/app pueden usar.
export {
  createEdition,
  editionLabel,
  findNextPublicEdition,
  findNextPublicEditions,
  findUpcomingEditionsForMembers,
  getEdition,
  getPublishedEdition,
  listEditionOptions,
  listEditionRefs,
  listEditions,
  listEditionsBetween,
  listEditionsByCommittee,
  listMemberEditionsForIcs,
  listPublicEditionsForIcs,
  listPublishedEditionsOf,
  type MemberEdition,
  type PublicEdition,
  previousEditionOf,
} from "./domain/editions";
export {
  getEvent,
  getPublishedEvent,
  listPublishedEvents,
  type PublicEvent,
} from "./domain/events";
export { buildIcs } from "./domain/ics-pure";
export {
  getEventRef,
  getMacroevent,
  getMacroeventEdition,
  listMacroevents,
} from "./domain/macroevents";
export { isMacroeventSlug, MACROEVENT_SLUGS, macroeventRoleCodes } from "./domain/macroevents-pure";
