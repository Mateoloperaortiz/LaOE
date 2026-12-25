import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { ResultBanner } from "@/app/admin/_kit/ResultBanner";
import { currentSeatAuthority, listMacroeventRoles } from "@/modules/people";
import { FOLLOW_UP_KINDS, roleQuestions, templateQuestions } from "@/modules/permanence";
import { tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button } from "@/shared/ui/Button";
import { Field, TextArea } from "@/shared/ui/Field";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { saveTemplateAction } from "../actions";

// Las preguntas de los formatos de la bitácora (ADR-197): la Presidencia las cambia sin tocar
// código. Lo ya escrito guarda las preguntas como estaban.

const [titulo] = tList("T-5134");
export const metadata: Metadata = { title: titulo };

function TemplateForm({
  id,
  title,
  target,
  questions,
  minRows,
}: {
  id: string;
  title: string;
  target: { kind: (typeof FOLLOW_UP_KINDS)[number]; roleCode?: string };
  questions: string[];
  minRows: number;
}) {
  const [, , unaPorLinea, guardar] = tList("T-5134");
  return (
    <form action={saveTemplateAction} className="flex flex-col gap-3">
      <h2 className="text-display-md">{title}</h2>
      {Object.entries(target).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field id={id} label={`${title}: ${unaPorLinea}`}>
        <TextArea
          id={id}
          name="questions"
          rows={Math.max(minRows, questions.length + 1)}
          defaultValue={questions.join("\n")}
        />
      </Field>
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {guardar}
      </Button>
    </form>
  );
}

export default async function Page({ searchParams }: PageProps<"/admin/cap/plantillas">) {
  const roles = await requireAdminAreaRoles("/admin/cap/plantillas");
  if ((await currentSeatAuthority(roles.actor.personId, "PRESIDENT")) !== "HOLDER") {
    redirect("/admin/cap");
  }
  const query = await searchParams;
  const templates = await Promise.all(
    FOLLOW_UP_KINDS.map(async (kind) => ({ kind, questions: await templateQuestions(kind) })),
  );
  // El empalme lleva, además de las generales, las preguntas propias de cada cargo de la mesa.
  const macroeventRoles = await listMacroeventRoles();
  const byRole = await Promise.all(
    macroeventRoles.map(async (role) => ({
      ...role,
      questions: await roleQuestions("EDITION_HANDOVER", role.code),
    })),
  );
  const kinds = tLabels("T-5123", FOLLOW_UP_KINDS);
  const [heading, intro] = tList("T-5134");
  const [, , , , , , volver] = tList("T-5130");

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader title={heading} description={intro} />
      <p className="text-sm">
        <Link href="/admin/cap">{volver}</Link>
      </p>
      <ResultBanner query={query} />
      <div className="grid gap-6 lg:grid-cols-2">
        {templates.map(({ kind, questions }) => (
          <TemplateForm
            key={kind}
            id={`plantilla-${kind}`}
            title={kinds[kind] ?? kind}
            target={{ kind }}
            questions={questions}
            minRows={4}
          />
        ))}
        {byRole.map((role) => (
          <TemplateForm
            key={role.code}
            id={`plantilla-cargo-${role.code}`}
            title={`${kinds.EDITION_HANDOVER ?? ""} · ${role.label}`}
            target={{ kind: "EDITION_HANDOVER", roleCode: role.code }}
            questions={role.questions}
            minRows={3}
          />
        ))}
      </div>
    </div>
  );
}
