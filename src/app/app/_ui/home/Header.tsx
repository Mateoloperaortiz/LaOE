import type { Actor } from "@/modules/identity";
import { dayKeyFor } from "@/modules/participation";
import { Elemento } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatCount } from "@/shared/copy/format";
import { APP_TIME_ZONE } from "@/shared/lib/dates-pure";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { BellIcon } from "@/shared/ui/icons/BellIcon";

export function Header({
  name,
  term,
  unread,
  balance,
}: {
  name: Actor["name"];
  term: { code: string } | null;
  unread: number;
  balance: number;
}) {
  const [noUnread, one, other] = tList("T-4889");
  const now = new Date();
  const date = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: APP_TIME_ZONE,
  }).format(now);
  return (
    <header className="member-home-header">
      <div>
        <h1>{t("T-060", { "nombre preferido": name })}</h1>
        <p>
          <time dateTime={dayKeyFor(now)}>{date}</time>
          {term ? ` · ${term.code}` : null}
        </p>
      </div>
      <Elemento kind="bucle" className="member-home-art" />
      <div className="member-home-utilities">
        <Link
          href="/app/avisos"
          className="member-bell"
          aria-label={unread === 0 ? noUnread : formatCount(unread, { one, other })}
        >
          <BellIcon size={20} />
          {unread > 0 ? (
            <span className="member-bell-count" aria-hidden="true">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Link>
        {term ? (
          <Link href="/app/gh-points" className="member-home-saldo">
            <strong>{t("T-065", { n: balance })}</strong>
            <span>{t("T-555")}</span>
          </Link>
        ) : null}
      </div>
    </header>
  );
}
