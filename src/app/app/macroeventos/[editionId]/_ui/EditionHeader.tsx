import { withQuery } from "@/app/_lib/search";
import type { getMacroeventEdition } from "@/modules/events";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

type Edition = NonNullable<Awaited<ReturnType<typeof getMacroeventEdition>>>;

/** La vuelta a macroeventos y la cabecera de un trámite de la edición, con «nueva» si no está abierta. */
export function EditionHeader({
  title,
  edition,
  back,
  request,
}: {
  title: string;
  edition: Edition;
  back: string;
  request: { path: string; label: string } | null;
}) {
  return (
    <>
      <Link
        href="/app/macroeventos"
        className={buttonClass({ variant: "enlace", className: "self-start" })}
      >
        {back}
      </Link>
      <ScreenHeader
        title={title}
        description={`${edition.eventName} · ${edition.name}`}
        actions={
          request ? (
            <Link href={withQuery(request.path, { nueva: "1" })} className={buttonClass({})}>
              {request.label}
            </Link>
          ) : null
        }
      />
    </>
  );
}
