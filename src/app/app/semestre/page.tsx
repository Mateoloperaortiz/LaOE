import type { Metadata } from "next";
import { single } from "@/app/_lib/search";
import { SEMESTER_CARDS } from "@/app/_lib/semester-cards";
import { loadSemester } from "@/app/_reads/semester";
import { requireActor } from "@/modules/identity";
import { committeeMembershipTitle } from "@/modules/people";
import { Cartel, Numeral, SelloOE } from "@/shared/brand";
import { t, tLabels, tList } from "@/shared/copy";
import { Section } from "../_ui/Section";

// «Tu semestre en la OE» (ADR-173): el resumen de un semestre cerrado, en la capa de marca. Se abre
// cuando cerró la permanencia del semestre; antes los números todavía cambian. Solo de la persona.

export const metadata: Metadata = { title: tList("T-4961")[0] };

export default async function SemesterPage({ searchParams }: PageProps<"/app/semestre">) {
  const actor = await requireActor("/app/semestre");
  const { term, summary } = await loadSemester(
    actor.personId,
    single((await searchParams).semestre),
  );
  const [title, introText, notClosedText, noClosedTermText] = tList("T-4961");
  if (!term || !summary) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <h1 className="titulo-pantalla">{title}</h1>
        <p className="text-tinta-secundaria">{term ? notClosedText : noClosedTermText}</p>
      </div>
    );
  }
  const { cards, committees } = summary;
  const labels = tLabels("T-4962", SEMESTER_CARDS);
  return (
    <div className="semestre flex max-w-2xl flex-col gap-6" data-capa="marca">
      <Cartel
        variant="azul"
        level="h1"
        size="hero"
        eyebrow={term.code}
        title={title}
        subtitle={introText.replace("{término}", term.code)}
        element={null}
      />
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        {cards.map((card) => (
          <li key={card.key} className="semestre-tarjeta" data-tarjeta={card.key}>
            <Numeral value={card.value} className="semestre-numero" />
            <span className="semestre-etiqueta">
              <span className="sr-only">{card.value} </span>
              {labels[card.key]}
            </span>
          </li>
        ))}
      </ul>
      {committees.length > 0 ? (
        <Section id="semestre-comites" title={t("T-4963")}>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {committees.map((item) => (
              <li key={item.id} className="font-semibold">
                {committeeMembershipTitle(item)}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <SelloOE size="lg" />
    </div>
  );
}
