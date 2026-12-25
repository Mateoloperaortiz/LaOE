/** Datos transportables de las vistas interactivas de agenda y materiales. */
export interface LogisticsGroup {
  type: "COMMITTEE" | "WORK_GROUP";
  id: string;
  name: string;
}
export interface AvailabilityPanelData {
  kind: "availability";
  path: string;
  termId: string;
  termLabel: string | null;
  today: string;
  endsOn: string | null;
  days: readonly string[];
  startMinute: number;
  endMinute: number;
  revision: string;
  slots: number[];
  groups: LogisticsGroup[];
  group: LogisticsGroup | null;
  canCreate: boolean;
  closed: boolean;
  canClose: boolean;
  pollId: string | null;
  comparison: {
    total: number;
    answered: number;
    counts: number[];
    members: { personId: string; name: string; slots: number[] | null }[];
  } | null;
}
export interface InventoryPanelData {
  kind: "inventory";
  valid: boolean;
  startsAt: string;
  endsAt: string;
  requestKey: string;
  items: { id: string; name: string; location: string; box: string; available: number }[];
  sources: {
    value: string;
    label: string;
    macro: boolean;
    events: { id: string; title: string; eventOn: string }[];
  }[];
}
export interface HostPanelData {
  kind: "host";
  occasionId: string;
  operatorId: string;
  canRegister: boolean;
  q: string;
}
export interface ConsoleLive {
  generatedAt: string;
  link: string;
  code: { value: string; secondsLeft: number } | null;
  counts: { label: string; value: number }[];
  recent: { id: string; name: string; detail: string }[];
  polls: {
    id: string;
    question: string;
    status: "DRAFT" | "OPEN" | "CLOSED";
    statusLabel: string;
    voters: number;
    secret: boolean;
    options: string[];
    results: { option: string; votes: number }[] | null;
  }[];
}
export interface ConsolePanelData {
  kind: "console";
  id: string;
  title: string;
  assembly: boolean;
  live: ConsoleLive;
  print: { heading: string; summary: string; columns: string[]; rows: string[][] };
}
export type Logistics =
  | AvailabilityPanelData
  | InventoryPanelData
  | HostPanelData
  | ConsolePanelData;
