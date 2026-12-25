import type { MobileRow } from "@/shared/mobile-screen";

export type {
  MobileAction,
  MobileField,
  MobileRow,
  MobileScreen,
  MobileSection,
} from "@/shared/mobile-screen";

import type { Actor } from "@/modules/identity";

export type MobileCommand = {
  path: string;
  run(actor: Actor, values: Record<string, string>): Promise<string>;
};

export function link(href: string, title: string, detail?: string): MobileRow {
  return { id: href, href, title, detail };
}

export function textRow(id: string, title: string, detail?: string): MobileRow {
  return { id, title, detail };
}
