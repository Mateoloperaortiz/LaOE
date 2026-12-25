import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BarraTitulo,
  Cartel,
  type CartelVariant,
  CommitteeLogo,
  DecorativeIsotype,
  Elemento,
  type ElementoKind,
  FEED_VARIANTS,
  feedVariant,
  Insignia,
  LogoOE,
  Numeral,
  SelloOE,
} from "@/shared/brand";
import { copyStatus, t } from "@/shared/copy";
import { copyCatalog } from "@/shared/copy/textos.generated";
import { FunctionalLayer } from "./_ui/FunctionalLayer";
import { Sample } from "./_ui/Sample";
import { WorkComponents, type WorkParams } from "./_ui/WorkComponents";

export const metadata: Metadata = { title: "Muestrario de marca", robots: { index: false } };

const VARIANTS: CartelVariant[] = ["paper", "azul", "amarillo", "naranja", "navy"];
const ELEMENTS: ElementoKind[] = [
  "estrella",
  "destello",
  "asterisco",
  "barras",
  "escalera",
  "franjas",
  "bucle",
  "bucle-doble",
  "espiral",
];
const COLORS = [
  ["oe-navy", "bg-oe-navy"],
  ["oe-blue", "bg-oe-blue"],
  ["oe-sky", "bg-oe-sky"],
  ["oe-yellow", "bg-oe-yellow"],
  ["oe-orange", "bg-oe-orange"],
  ["oe-paper", "bg-oe-paper"],
  ["oe-yellow-soft", "bg-oe-yellow-soft"],
  ["oe-orange-soft", "bg-oe-orange-soft"],
  ["oe-blue-soft", "bg-oe-blue-soft"],
  ["oe-cream", "bg-oe-cream"],
  ["oe-ink", "bg-oe-ink"],
] as const;
const COMMITTEE_SLUGS = ["a3", "pixel", "cigma", "gemis", "eco", "vision"];

function PendingCopy() {
  const pendingCodes = (Object.keys(copyCatalog) as (keyof typeof copyCatalog)[]).filter((code) =>
    copyStatus(code).startsWith("Pendiente"),
  );
  return (
    <section className="flex flex-col gap-4">
      <BarraTitulo color="azul" className="self-start">
        Textos pendientes
      </BarraTitulo>
      <p className="max-w-prose">
        {pendingCodes.length} textos del inventario siguen marcados como pendientes; el código
        muestra su propuesta o nada, nunca inventa.
      </p>
      <ul className="grid list-none gap-1 p-0 text-sm sm:grid-cols-2">
        {pendingCodes.map((code) => (
          <li key={code}>
            <code>{code}</code> · {copyCatalog[code].where}
          </li>
        ))}
      </ul>
      <p className="text-sm text-tinta-suave">{t("T-009")}</p>
    </section>
  );
}

// Muestrario de la línea gráfica para revisar cada pieza contra docs/07-marca.md. Solo en desarrollo.
export default async function BrandPage({ searchParams }: PageProps<"/marca">) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  const query = await searchParams;
  const workParams: WorkParams = Object.fromEntries(
    (["densidad", "orden", "dir", "registro", "hoja"] as const).flatMap((key) => {
      const value = query[key];
      return typeof value === "string" ? [[key, value]] : [];
    }),
  );
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="eyebrow">Solo en desarrollo</p>
        <h1 className="text-display-lg">Muestrario de marca</h1>
        <p className="max-w-prose text-lg">
          Cada pieza de la línea gráfica traducida a la web, para revisarla contra el manual en
          claro y oscuro y en tres anchos.
        </p>
      </header>

      <Sample color="azul" title="Color">
        <ul className="grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4 lg:grid-cols-6">
          {COLORS.map(([name, className]) => (
            <li key={name} className="flex flex-col gap-2">
              <span className={`block h-16 rounded-lg border border-borde ${className}`} />
              <code className="text-xs">{name}</code>
            </li>
          ))}
        </ul>
      </Sample>

      <Sample color="amarillo" title="Tipografía">
        <p className="font-display text-display-xl uppercase">Títulos condensados</p>
        <p className="text-titulo-lg font-semibold">Subtítulos en la familia de contenido</p>
        <p className="max-w-prose">
          Cuerpo con interlineado amplio y párrafos cortos. El manual no usa cursivas; la web
          tampoco.
        </p>
        <p className="eyebrow">Etiqueta pequeña con espaciado amplio</p>
        <div className="flex items-end gap-6">
          <Numeral value={1} className="text-display-xl" />
          <Numeral value={2} className="text-display-xl" />
          <Numeral value={3} className="text-display-xl" />
        </div>
      </Sample>

      <Sample color="naranja" title="Carteles">
        <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {VARIANTS.map((variant) => (
            <li key={variant}>
              <Cartel
                variant={variant}
                level="h3"
                title={variant}
                subtitle="Con textura e isotipo"
              />
            </li>
          ))}
          <li>
            <Cartel
              variant="azul"
              level="h3"
              title="Con logo"
              committee={{ slug: "a3", name: "A3" }}
              isotype={false}
            />
          </li>
        </ul>
        <p className="text-sm text-tinta-suave">
          Rotación del feed: {FEED_VARIANTS.map((_, index) => feedVariant(index)).join(" → ")}
        </p>
      </Sample>

      <Sample color="sky" title="Elementos gráficos">
        <ul className="grid list-none grid-cols-3 gap-6 p-0 sm:grid-cols-5 lg:grid-cols-9">
          {ELEMENTS.map((element, index) => (
            <li key={element} className="flex flex-col items-center gap-2">
              <Elemento
                kind={element}
                className={`size-20 ${["text-oe-orange", "text-oe-blue", "text-oe-yellow"][index % 3]}`}
              />
              <code className="text-xs">{element}</code>
            </li>
          ))}
        </ul>
      </Sample>

      <Sample color="blue-soft" title="Logos">
        <div className="flex flex-wrap items-end gap-8 text-titulo">
          <LogoOE height={140} />
          <span className="rounded-xl bg-oe-navy p-4 text-oe-paper">
            <LogoOE height={140} />
          </span>
          <DecorativeIsotype size={120} className="opacity-30" />
          {COMMITTEE_SLUGS.map((slug) => (
            <CommitteeLogo key={slug} slug={slug} name={slug.toUpperCase()} size={72} />
          ))}
        </div>
      </Sample>

      <Sample color="yellow-soft" title="Insignias y sello">
        <div className="flex flex-wrap gap-2">
          <Insignia background="amarillo">Activo</Insignia>
          <Insignia background="azul">General de A3</Insignia>
          <Insignia background="naranja">Nuevo</Insignia>
          <Insignia background="navy">Honorario</Insignia>
          <Insignia background="sky">En licencia</Insignia>
          <Insignia background="paper">Retirado</Insignia>
        </div>
        <SelloOE size="lg" />
      </Sample>

      <FunctionalLayer />

      <section id="trabajo" className="flex scroll-mt-6 flex-col gap-6">
        <BarraTitulo color="amarillo" className="self-start">
          Componentes de trabajo
        </BarraTitulo>
        <p className="max-w-prose">
          Tramo R6-B: la tabla de trabajo con orden, densidad y selección; la barra de acciones en
          lote; la vista dividida con su panel de detalle; los campos de formulario y la hoja
          inferior. La URL lleva el estado, así que cada vista se puede compartir.
        </p>
        <WorkComponents params={workParams} />
      </section>

      <PendingCopy />
    </div>
  );
}
