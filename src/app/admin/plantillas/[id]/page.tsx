import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecordButton } from "@/app/admin/_kit/RecordForm";
import { getTemplate, previewTemplateFor } from "@/modules/comms";
import { requireAdminActor } from "@/modules/identity";
import { BarraTitulo } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { isGeneratedId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { sendTestAction } from "./actions";

// Se inserta el fragmento del cuerpo (`preview`), nunca el documento completo: al insertar un `<body>`
// con estilos el navegador se los aplica a toda la página (ADR-038).

export async function generateMetadata({
  params,
}: PageProps<"/admin/plantillas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const template = isGeneratedId(id) ? await getTemplate(id) : null;
  return { title: template?.name ?? t("T-1115") };
}

export default async function Page({ params, searchParams }: PageProps<"/admin/plantillas/[id]">) {
  const { id } = await params;
  const actor = await requireAdminActor(`/admin/plantillas/${id}`);
  const template = isGeneratedId(id) ? await getTemplate(id) : null;
  if (!template) {
    notFound();
  }
  const search = await searchParams;
  const sentTo = typeof search.prueba === "string" ? search.prueba : "";
  const rejectedTo = typeof search.pruebaRechazada === "string" ? search.pruebaRechazada : "";
  const preview = await previewTemplateFor(id, actor.personId);
  const [slugLabel, , subjectLabel] = tList("T-1116");
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="eyebrow">
          <Link href="/admin/plantillas">{t("T-1115")}</Link> · {slugLabel}: {template.slug}
        </p>
        <BarraTitulo level="h1" color="azul" className="self-start">
          {template.name}
        </BarraTitulo>
        <p className="text-tinta-suave">
          {subjectLabel}:{" "}
          <span className="font-semibold text-tinta">{preview?.subject ?? template.subject}</span>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/admin/plantillas?editar=${template.id}`}
            className="boton-secundario text-sm"
          >
            {t("T-252")}
          </Link>
          <RecordButton
            action={sendTestAction}
            hidden={{ templateId: template.id }}
            className="boton-primario text-sm"
          >
            {t("T-1120")}
          </RecordButton>
          {sentTo ? (
            <output className="text-sm font-semibold text-titulo">
              {t("T-1121", { correo: sentTo })}
            </output>
          ) : null}
          {rejectedTo ? (
            <p role="alert" className="text-sm font-semibold text-titulo">
              {t("T-3250", { correo: rejectedTo })}
            </p>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="vista-previa" className="flex flex-col gap-4">
        <BarraTitulo color="amarillo" className="self-start">
          <span id="vista-previa">{t("T-1119")}</span>
        </BarraTitulo>
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-1118")}</p>
        {preview ? (
          <div
            // El correo se ve con su propio diseño de marca, no con el de la pantalla (ADR-158).
            data-capa="marca"
            className="overflow-x-auto rounded-[var(--radius-cartel)] border border-borde bg-white text-black"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML generado por la app desde Markdown escapado (ADR-038 regla 8)
            dangerouslySetInnerHTML={{ __html: preview.preview }}
          />
        ) : null}
      </section>
    </div>
  );
}
