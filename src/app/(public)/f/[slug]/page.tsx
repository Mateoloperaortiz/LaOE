import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { SearchParams } from "@/app/_lib/search";
import { excerpt } from "@/modules/content";
import { editionLabel, getEdition } from "@/modules/events";
import { FORM_SLUG, getPublicForm, HONEYPOT_FIELD } from "@/modules/forms";
import { type Actor, getActor, loginUrl } from "@/modules/identity";
import { getPrivacyPolicyState } from "@/modules/system";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { SelloOE } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { pageMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";
import { Notice } from "../../_ui/Aviso";
import { SubmissionForm } from "./FormularioPublico";

// Formulario propio (ADR-013, ADR-037): público sin sesión o de miembros con sesión; cerrado, agotado
// o fuera de ventana muestra su aviso; al enviar, el texto de gracias del formulario o T-859.

export const dynamic = "force-dynamic";

async function loadForm(slug: string) {
  return FORM_SLUG.test(slug) ? getPublicForm(slug) : null;
}

export async function generateMetadata({ params }: PageProps<"/f/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const form = await loadForm(slug);
  if (!form) {
    return {};
  }
  return {
    ...pageMetadata({
      title: form.title,
      description: excerpt(form.description, 160),
      path: `/f/${form.slug}`,
    }),
    robots: { index: false },
  };
}

type LoadedForm = NonNullable<Awaited<ReturnType<typeof loadForm>>>;
type Receipt = Awaited<ReturnType<typeof loadReceipt>>;

async function loadReceipt({ parsedActions: { editionId } }: LoadedForm, search: SearchParams) {
  const { entrada: ticketCode } = search;
  return {
    edition: search.inscrito === "1" && editionId ? await getEdition(editionId) : null,
    // La entrada recién emitida (ADR-187): solo un código con la forma de los que genera la casa.
    ticketCode:
      typeof ticketCode === "string" && /^[A-Za-z0-9_-]{24}$/.test(ticketCode) ? ticketCode : null,
  };
}

function SubmittedMessage({
  thanks,
  receipt: { edition, ticketCode },
}: {
  thanks: string | null;
  receipt: Receipt;
}) {
  const [viewTicket, keepIt] = tList("T-5032");
  return (
    <section aria-live="polite" className="flex max-w-2xl flex-col gap-4">
      {thanks ? <Markdown source={thanks} /> : <p className="text-display-md">{t("T-859")}</p>}
      {edition ? <p className="text-lg">{t("T-867", { edición: editionLabel(edition) })}</p> : null}
      {edition && ticketCode ? (
        <p className="flex flex-col gap-1">
          <Link
            href={`/entrada/${ticketCode}`}
            className="self-start text-lg font-semibold underline"
          >
            {viewTicket}
          </Link>
          <span>{keepIt}</span>
        </p>
      ) : null}
      <SelloOE size="md" />
    </section>
  );
}

function FormContent({
  form,
  actor,
  receipt,
  policyReady,
}: {
  form: LoadedForm;
  actor: Actor | null;
  receipt: Receipt | null;
  policyReady: boolean;
}) {
  if (actor?.membershipStatus === "ON_LEAVE") return <Notice>{t("T-2041")}</Notice>;
  if (receipt) return <SubmittedMessage thanks={form.thanks} receipt={receipt} />;
  if (form.state === "FULL") return <Notice>{t("T-861")}</Notice>;
  if (form.state === "CLOSED") return <Notice>{t("T-860")}</Notice>;
  if (form.consentRequired && !policyReady) return <PrivacyPolicyNotice />;
  return (
    <SubmissionForm
      slug={form.slug}
      fields={form.parsedFields}
      isPublic={form.audience === "PUBLIC"}
      consentRequired={form.consentRequired}
      honeypotName={HONEYPOT_FIELD}
      memberLine={actor ? t("T-872", { nombre: actor.name, correo: actor.email }) : null}
    />
  );
}

export default async function FormPage({ params, searchParams }: PageProps<"/f/[slug]">) {
  const { slug } = await params;
  const search = await searchParams;
  const form = await loadForm(slug);
  if (!form) {
    notFound();
  }
  const actor = await getActor();
  const policy = await getPrivacyPolicyState();
  if (form.audience === "MEMBERS" && !actor) {
    redirect(loginUrl(`/f/${slug}`));
  }
  const receipt = search.ok === "1" ? await loadReceipt(form, search) : null;
  return (
    <>
      <Afiche variant="azul" title={form.title} />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        {form.description ? <Markdown source={form.description} /> : null}
        <FormContent form={form} actor={actor} receipt={receipt} policyReady={policy.ready} />
      </div>
    </>
  );
}
