import type { RequestMenuOption } from "@/app/_lib/request-menu";
import type { RequestKind } from "@/modules/crm";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";

export function RequestMenu({
  options,
  pendingKinds,
  hrefFor,
}: {
  options: readonly RequestMenuOption[];
  pendingKinds: ReadonlySet<RequestKind>;
  hrefFor: (extra: Record<string, string>) => string;
}) {
  return (
    <section aria-labelledby="new-request" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="new-request" className="text-2xl">
          {t("T-1580")}
        </h2>
      </div>
      <ul className="member-row-list list-none rounded-tarjeta bg-superficie p-1 sombra-flota">
        {options.map((option) => (
          <li key={option.type} className="min-w-0">
            <Link
              href={hrefFor({ tipo: option.type })}
              className="flex min-h-14 items-center justify-between gap-3 rounded-control px-4 py-3 text-titulo no-underline hover:bg-relleno"
            >
              <span className="flex flex-col gap-1">
                <span className="font-semibold">{option.title}</span>
                {pendingKinds.has(option.kind) ? (
                  <span className="text-sm text-tinta-suave">
                    {t("T-891", { tipo: option.label })}
                  </span>
                ) : null}
              </span>
              <ChevronRightIcon size={18} className="shrink-0 text-tinta-secundaria" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
