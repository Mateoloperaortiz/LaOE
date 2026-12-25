import type { FormView } from "@/modules/forms";
import { formStatusCell } from "@/modules/forms/admin";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function FormHeader({ view }: { view: FormView & { submissionCount: number } }) {
  const [publicAudience, memberAudience] = tList("T-911");
  const status = formStatusCell(view.status);
  const [publicLink, seeAsPeople] = tList("T-920");
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg">{view.title}</h1>
        <Insignia background={status.badge}>{status.text}</Insignia>
        <Insignia background="sky">
          {view.audience === "PUBLIC" ? publicAudience : memberAudience}
        </Insignia>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <span>
          {publicLink}: <code>/f/{view.slug}</code>
        </span>
        <a href={`/f/${view.slug}`} target="_blank" rel="noopener noreferrer" className="underline">
          {seeAsPeople}
        </a>
        <Link href={`/admin/formularios?editar=${view.id}`} className="underline">
          {t("T-252")}
        </Link>
        <Link href={`/admin/formularios/${view.id}/respuestas`} className="underline">
          {tList("T-910")[11]} ({view.submissionCount})
        </Link>
      </div>
    </header>
  );
}
