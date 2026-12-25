import { asksForEvaluation, isUrgentNotice, noticeKey, noticeText } from "@/app/_lib/notices";
import type { Notice } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El cierre no se avisa acá: la página ya muestra el resultado. */
export function Notices({
  notices,
  committeeNames,
}: {
  notices: Notice[];
  committeeNames: ReadonlyMap<string, string>;
}) {
  const visible = notices.filter((notice) => notice.kind !== "TERM_CLOSED");
  if (visible.length === 0) return null;
  return (
    <ul className="flex list-none flex-col gap-2 p-0" aria-label={t("T-110")}>
      {visible.map((notice) => (
        <li
          key={noticeKey(notice)}
          className={`rounded-xl px-4 py-3 font-semibold ${isUrgentNotice(notice) ? "bg-oe-orange text-oe-navy" : "bg-oe-yellow-soft text-oe-navy"}`}
        >
          {noticeText(notice, committeeNames)}
          {asksForEvaluation(notice) ? (
            <>
              {" "}
              <Link href="/admin/permanencia/evaluaciones" className="underline">
                {t("T-700")}
              </Link>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
