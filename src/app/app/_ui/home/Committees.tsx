import type { MemberHome } from "@/app/_reads/member-home";
import { committeeRolesLabel } from "@/modules/people";
import { CommitteeLogo } from "@/shared/brand";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { UsersGroupIcon } from "@/shared/ui/icons/UsersGroupIcon";
import { Block, SURFACE } from "./Block";

export function Committees({ committees }: { committees: MemberHome["mine"]["committees"] }) {
  if (committees.length === 0) return null;
  return (
    <Block id="tus-comites" title={t("T-375")}>
      <ul className="grid list-none gap-3 p-0 sm:grid-cols-2 min-[960px]:grid-cols-1">
        {committees.map((item) => (
          <li key={item.id}>
            <Link
              href={`/app/comites/${item.committeeSlug}`}
              className={`flex items-center gap-4 p-4 no-underline ${SURFACE}`}
            >
              {item.logoKey ? (
                <span aria-hidden="true">
                  <CommitteeLogo
                    slug={item.logoKey}
                    name={item.committeeName}
                    size={32}
                    className="shrink-0"
                  />
                </span>
              ) : (
                <UsersGroupIcon size={28} className="shrink-0" />
              )}
              <span className="flex flex-col">
                <span className="titulo-tarjeta">{item.committeeName}</span>
                <span className="text-secundario text-tinta-secundaria">
                  {committeeRolesLabel(item.roles, item.roleLabel)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Block>
  );
}
