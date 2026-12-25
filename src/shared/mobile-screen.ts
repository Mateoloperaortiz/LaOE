import type { EmblemElement } from "./brand/emblem-paths";
import type { Delivery, FieldTimer } from "./lib/mobile-delivery";
import type { Logistics } from "./lib/mobile-logistics";

export type MobileField = {
  name: string;
  label: string;
  type:
    | "text"
    | "number"
    | "multiline"
    | "select"
    | "password"
    | "photo"
    | "email"
    | "phone"
    | "datetime"
    | "date"
    | "checkbox"
    | "multiselect"
    | "evidence";
  help?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
};
export type MobileAction = {
  id: string;
  label: string;
  values?: Record<string, string>;
  fields?: MobileField[];
};
export type MobileRow = {
  id: string;
  title: string;
  detail?: string | undefined;
  meta?: string | undefined;
  href?: string | undefined;
  browser?: boolean;
  image?: string | undefined;
  imageAspectRatio?: number;
  avatar?: boolean;
  emblem?: { element: EmblemElement; level: number; unlocked: boolean };
  badge?: { label: string; active: boolean };
  agenda?: { day: string; time: string; location: string; range?: string };
  noticeTone?: "info" | "warning";
  challengePreview?: {
    kind: string;
    audience: string;
    state: string;
    status: { label: string; tone: "paper" | "yellow" | "orange" | "sky" };
    closing: string;
    prize: string;
    notes: string[];
  };
  progress?: { value: number; max: number; threshold?: number; label: string; valueLabel?: string };
  primary?: boolean;
  markdown?: string | undefined;
  qr?: string;
  timer?: FieldTimer;
  loanReminder?: { personId: string; endsAt: string };
  action?: MobileAction | undefined;
};
export type MobileSection = {
  id: string;
  title?: string | undefined;
  link?: { title: string; href: string };
  description?: string;
  style?: "feature" | "card" | "list";
  rows: MobileRow[];
};
export type MobileScreen = {
  album?: { collectionTitle: string; count: number; page: number; pageSize: number };
  home?: { unread: number; unreadLabel: string; balance?: { label: string; linkLabel: string } };
  delivery?: Delivery;
  logistics?: Logistics;
  eyebrow?: string;
  links?: Array<{ id: string; title: string; href: string }>;
  title: string;
  subtitle?: string | undefined;
  sections: MobileSection[];
};
