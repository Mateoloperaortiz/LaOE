import { ASSEMBLY_POLL_STATUSES, listPolls } from "@/modules/participation";
import { ConsultasEnVivo } from "@/modules/participation/components/ConsultasEnVivo";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { createPollAction, pollStatusAction } from "../actions";

/** Las consultas de una asamblea (ADR-180): crear, abrir y cerrar, con los resultados en vivo. */
export async function AssemblyPolls({ occasionId }: { occasionId: string }) {
  const polls = await listPolls(occasionId, { includeDrafts: true });
  const [title, question, options, secret, create, open, close, present] = tList("T-4992");
  const statuses = tLabels("T-4999", ASSEMBLY_POLL_STATUSES);
  return (
    <section aria-labelledby="consultas-titulo" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="consultas-titulo" className="text-display-md">
          {title}
        </h2>
        <Link
          href={`/presentar/asamblea/${occasionId}`}
          target="_blank"
          className="boton-secundario min-h-11 px-4 py-2 text-sm"
        >
          {present}
        </Link>
      </div>
      <ConsultasEnVivo
        url={`/api/asambleas/${occasionId}/vivo?vista=consola`}
        initial={polls}
        labels={{
          statuses: { ...statuses },
          votes: t("T-5000"),
          secret: t("T-5001"),
          empty: "",
        }}
        occasionId={occasionId}
        operator={{ action: pollStatusAction, open, close }}
      />
      <ActionForm
        action={createPollAction}
        className="flex max-w-xl flex-col gap-3 rounded-xl border border-borde p-4"
      >
        <input type="hidden" name="occasionId" value={occasionId} />
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {question}
          <input
            name="question"
            required
            minLength={3}
            className="rounded-xl border border-borde bg-fondo px-3 py-2 font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {options}
          <textarea
            name="options"
            required
            rows={4}
            className="rounded-xl border border-borde bg-fondo px-3 py-2 font-normal"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="secret" />
          {secret}
        </label>
        <AdminSubmitButton type="submit" className="boton-secundario self-start">
          {create}
        </AdminSubmitButton>
      </ActionForm>
    </section>
  );
}
