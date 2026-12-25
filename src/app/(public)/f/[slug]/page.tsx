import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { SearchParams } from "@/app/_lib/search";
import { excerpt } from "@/modules/content";
import { getEdition } from "@/modules/events";
import { getPublicForm, HONEYPOT_FIELD } from "@/modules/forms";
import { type Actor, getActor } from "@/modules/identity";
import { getPrivacyPolicyState } from "@/modules/system";
import { PrivacyPolicyNotice } from "@/modules/system/components/PrivacyPolicyNotice";
import { SelloOE } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { paginaMetadata } from "@/shared/lib/seo";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Markdown } from "@/shared/ui/Markdown";
import { Afiche } from "../../_ui/Afiche";
import { Aviso } from "../../_ui/Aviso";
import { isSlug } from "../../_ui/slug";
import { FormularioPublico } from "./FormularioPublico";

// Formulario propio (ADR-013, ADR-037): público sin sesión o de miembros con sesión; cerrado, agotado
// o fuera de ventana muestra su aviso; al enviar, el texto de gracias del formulario o T-859.

export const dynamic = "force-dynamic";

async function cargar(slug: string) {
  return isSlug(slug) ? getPublicForm(slug) : null;
}

export async function generateMetadata({ params }: PageProps<"/f/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const formulario = await cargar(slug);
  if (!formulario) {
    return {};
  }
  return {
    ...paginaMetadata({
      title: formulario.title,
      description: excerpt(formulario.description, 160),
      path: `/f/${formulario.slug}`,
    }),
    robots: { index: false },
  };
}

type Formulario = NonNullable<Awaited<ReturnType<typeof cargar>>>;
type Comprobante = Awaited<ReturnType<typeof comprobante>>;

async function comprobante({ parsedActions: { editionId } }: Formulario, search: SearchParams) {
  const { entrada } = search;
  return {
    edicion: search.inscrito === "1" && editionId ? await getEdition(editionId) : null,
    // La entrada recién emitida (ADR-187): solo un código con la forma de los que genera la casa.
    entrada: typeof entrada === "string" && /^[A-Za-z0-9_-]{24}$/.test(entrada) ? entrada : null,
  };
}

function Enviado({
  gracias,
  comprobante: { edicion, entrada },
}: {
  gracias: string | null;
  comprobante: Comprobante;
}) {
  const [verEntrada, guardala] = tList("T-5032");
  return (
    <section aria-live="polite" className="flex max-w-2xl flex-col gap-4">
      {gracias ? <Markdown source={gracias} /> : <p className="text-display-md">{t("T-859")}</p>}
      {edicion ? (
        <p className="text-lg">
          {t("T-867", { edición: `${edicion.eventName} · ${edicion.name}` })}
        </p>
      ) : null}
      {edicion && entrada ? (
        <p className="flex flex-col gap-1">
          <Link href={`/entrada/${entrada}`} className="self-start text-lg font-semibold underline">
            {verEntrada}
          </Link>
          <span>{guardala}</span>
        </p>
      ) : null}
      <SelloOE tamano="md" />
    </section>
  );
}

function Contenido({
  formulario,
  actor,
  enviado,
  policyReady,
}: {
  formulario: Formulario;
  actor: Actor | null;
  enviado: Comprobante | null;
  policyReady: boolean;
}) {
  if (actor?.membershipStatus === "ON_LEAVE") return <Aviso>{t("T-2041")}</Aviso>;
  if (enviado) return <Enviado gracias={formulario.thanks} comprobante={enviado} />;
  if (formulario.state === "FULL") return <Aviso>{t("T-861")}</Aviso>;
  if (formulario.state === "CLOSED") return <Aviso>{t("T-860")}</Aviso>;
  if (formulario.consentRequired && !policyReady) return <PrivacyPolicyNotice />;
  const [firstName, lastName, email] = tList("T-851");
  return (
    <FormularioPublico
      slug={formulario.slug}
      fields={formulario.parsedFields}
      isPublic={formulario.audience === "PUBLIC"}
      consentRequired={formulario.consentRequired}
      honeypotName={HONEYPOT_FIELD}
      memberLine={actor ? t("T-872", { nombre: actor.name, correo: actor.email }) : null}
      labels={{
        firstName,
        lastName,
        email,
        requiredNote: t("T-866"),
        consent: t("T-154"),
        policyLink: t("T-865"),
        submit: t("T-852"),
        honeypot: t("T-873"),
        multiHelp: t("T-870"),
        dateHelp: t("T-871"),
        required: t("T-853"),
      }}
    />
  );
}

export default async function FormularioPage({ params, searchParams }: PageProps<"/f/[slug]">) {
  const { slug } = await params;
  const search = await searchParams;
  const formulario = await cargar(slug);
  if (!formulario) {
    notFound();
  }
  const actor = await getActor();
  const policy = await getPrivacyPolicyState();
  if (formulario.audience === "MEMBERS" && !actor) {
    redirect(`/ingresar?next=${encodeURIComponent(`/f/${slug}`)}`);
  }
  const enviado = search.ok === "1" ? await comprobante(formulario, search) : null;
  return (
    <>
      <Afiche variante="azul" titulo={formulario.title} />
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-12">
        {formulario.description ? <Markdown source={formulario.description} /> : null}
        <Contenido
          formulario={formulario}
          actor={actor}
          enviado={enviado}
          policyReady={policy.ready}
        />
      </div>
    </>
  );
}
