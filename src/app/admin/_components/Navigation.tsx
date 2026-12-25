"use client";

import { usePathname } from "next/navigation";
import { type ComponentType, useId, useState } from "react";
import type { AdminNavGroup, AdminSpaceIcon } from "@/shared/admin-kit/navigation";
import { t, tList } from "@/shared/copy/client";
import { activeHref } from "@/shared/lib/active-href";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { AdjustmentsIcon } from "@/shared/ui/icons/AdjustmentsIcon";
import { BriefcaseIcon } from "@/shared/ui/icons/BriefcaseIcon";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { ClipboardCheckIcon } from "@/shared/ui/icons/ClipboardCheckIcon";
import { FlagIcon } from "@/shared/ui/icons/FlagIcon";
import type { IconProps } from "@/shared/ui/icons/Glyph";
import { HomeIcon } from "@/shared/ui/icons/HomeIcon";
import { InboxIcon } from "@/shared/ui/icons/InboxIcon";
import { MessageIcon } from "@/shared/ui/icons/MessageIcon";
import { QrcodeIcon } from "@/shared/ui/icons/QrcodeIcon";
import { StarIcon } from "@/shared/ui/icons/StarIcon";
import { UserPlusIcon } from "@/shared/ui/icons/UserPlusIcon";
import { UsersGroupIcon } from "@/shared/ui/icons/UsersGroupIcon";
import { UsersIcon } from "@/shared/ui/icons/UsersIcon";
import { WalletIcon } from "@/shared/ui/icons/WalletIcon";
import { PinnedLists } from "./PinnedPages";

const SPACE_ICONS: Record<AdminSpaceIcon, ComponentType<IconProps>> = {
  people: UsersIcon,
  committees: UsersGroupIcon,
  admission: UserPlusIcon,
  communication: MessageIcon,
  participation: StarIcon,
  permanence: ClipboardCheckIcon,
  finance: WalletIcon,
  macroevents: FlagIcon,
  board: BriefcaseIcon,
  system: AdjustmentsIcon,
};

function NavLink({
  href,
  icon: Icon,
  label,
  current,
  onNavigate,
}: {
  href: string;
  icon: ComponentType<IconProps>;
  label: string;
  current: string | undefined;
  onNavigate: (() => void) | undefined;
}) {
  return (
    <Link
      href={href}
      onClick={() => onNavigate?.()}
      aria-current={current === href ? "page" : undefined}
      className="admin-nav-link"
    >
      <span className="admin-nav-icon">
        <Icon size={18} />
      </span>
      <span className="admin-nav-label">{label}</span>
    </Link>
  );
}

/** Un espacio de la barra con sus destinos; en el riel no se despliega y su botón abre el cajón. */
function NavGroup({
  group,
  open,
  rail,
  selected,
  activeHref,
  listId,
  onToggle,
  onNavigate,
}: {
  group: AdminNavGroup;
  open: boolean;
  rail: boolean;
  /** Si la página abierta es de este espacio. */
  selected: boolean;
  activeHref: string | undefined;
  listId: string;
  onToggle: () => void;
  onNavigate: (() => void) | undefined;
}) {
  const Icon = group.icon ? SPACE_ICONS[group.icon] : null;
  return (
    <div className="admin-nav-group">
      <button
        type="button"
        className="admin-nav-group-toggle"
        data-active={selected ? "true" : undefined}
        aria-expanded={rail ? undefined : open}
        aria-controls={rail ? undefined : listId}
        aria-haspopup={rail ? "dialog" : undefined}
        title={rail ? group.label : undefined}
        onClick={onToggle}
      >
        {Icon ? (
          <span className="admin-nav-icon">
            <Icon size={18} />
          </span>
        ) : null}
        <span className="admin-nav-label">{group.label}</span>
        <span className="admin-nav-chevron">
          <ChevronRightIcon size={14} />
        </span>
      </button>
      <ul id={listId} hidden={!open} className="admin-nav-items">
        {group.items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={() => onNavigate?.()}
              aria-current={activeHref === item.href ? "page" : undefined}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Navigation({
  groups,
  showHome,
  rail = false,
  initialOpen,
  onOpenSpace,
  onNavigate,
  fieldMode = false,
}: {
  groups: AdminNavGroup[];
  showHome: boolean;
  /** En el menú del celular, el modo de campo va debajo de la Mesa (ADR-168). */
  fieldMode?: boolean;
  /** En el riel, un espacio no se despliega: abre el cajón en ese espacio. */
  rail?: boolean;
  initialOpen?: string | null;
  onOpenSpace?: (id: string) => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const id = useId();
  const current = activeHref(
    pathname,
    [
      ...(showHome ? ["/admin"] : []),
      "/admin/mesa",
      "/admin/calendario",
      ...groups.flatMap((group) => group.items.map((item) => item.href)),
    ],
    "/admin",
  );
  const activeGroupId = groups.find((group) =>
    group.items.some((item) => item.href === current),
  )?.id;
  const defaultOpen = activeGroupId ?? groups[0]?.id;
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    initialOpen ? { [initialOpen]: true } : {},
  );
  const link = { current, onNavigate };
  return (
    <nav aria-label={t("T-236")} className="admin-navigation">
      {showHome ? <NavLink href="/admin" icon={HomeIcon} label={t("T-4929")} {...link} /> : null}
      <NavLink href="/admin/mesa" icon={InboxIcon} label={t("T-5044")} {...link} />
      <NavLink
        href="/admin/calendario"
        icon={CalendarEventIcon}
        label={tList("T-4918")[0]}
        {...link}
      />
      {fieldMode ? (
        <NavLink
          href="/admin/campo"
          icon={QrcodeIcon}
          label={tList("T-4909")[0]}
          current={pathname}
          onNavigate={onNavigate}
        />
      ) : null}
      {rail ? null : <PinnedLists onNavigate={onNavigate} />}
      <p className="admin-nav-section">{t("T-5041")}</p>
      {groups.map((group) => {
        const open = !rail && (expanded[group.id] ?? group.id === defaultOpen);
        return (
          <NavGroup
            key={group.id}
            group={group}
            open={open}
            rail={rail}
            selected={group.id === activeGroupId}
            activeHref={current}
            listId={`${id}-${group.id}`}
            onToggle={() =>
              rail ? onOpenSpace?.(group.id) : setExpanded({ ...expanded, [group.id]: !open })
            }
            onNavigate={onNavigate}
          />
        );
      })}
    </nav>
  );
}
