import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { type MentorshipPerson, mentorshipsFor } from "@/modules/people";
import { tList } from "@/shared/copy";
import { PageHeader } from "../_ui/PageHeader";
import { Section } from "../_ui/Section";

// Padrinos (ADR-185): el nuevo ve a su padrino y el padrino a sus ahijados, por su nombre y sus
// comités del semestre. Un egresado con acceso (ADR-184) también entra: es padrino desde afuera.

export const metadata: Metadata = { title: tList("T-5016")[0] };

function PersonCard({ item, alumniLabel }: { item: MentorshipPerson; alumniLabel: string }) {
  const detail = item.alumni ? [alumniLabel, ...item.committees] : item.committees;
  return (
    <li className="flex flex-col gap-1 rounded-tarjeta bg-superficie p-4">
      <span className="font-semibold">{item.name}</span>
      {detail.length > 0 ? (
        <span className="text-secundario text-tinta-secundaria">{detail.join(" · ")}</span>
      ) : null}
    </li>
  );
}

export default async function MentorshipsPage() {
  const actor = await requireActor("/app/padrinos");
  const { mentor, mentees } = await mentorshipsFor(actor.personId);
  const [title, intro, mentorTitle, menteesTitle, alumniLabel, empty] = tList("T-5016");
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title={title} intro={intro} />
      {!mentor && mentees.length === 0 ? <p className="text-tinta-secundaria">{empty}</p> : null}
      {mentor ? (
        <Section id="padrinos-padrino" title={mentorTitle}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            <PersonCard item={mentor} alumniLabel={alumniLabel} />
          </ul>
        </Section>
      ) : null}
      {mentees.length > 0 ? (
        <Section id="padrinos-ahijados" title={menteesTitle}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {mentees.map((item) => (
              <PersonCard key={item.personId} item={item} alumniLabel={alumniLabel} />
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
