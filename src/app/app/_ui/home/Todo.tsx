import { TODO_KINDS, type TodoItem } from "@/app/_lib/today-items";
import type { MemberHome } from "@/app/_reads/member-home";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { CalendarEventIcon } from "@/shared/ui/icons/CalendarEventIcon";
import { ChevronRightIcon } from "@/shared/ui/icons/ChevronRightIcon";
import { ClipboardCheckIcon } from "@/shared/ui/icons/ClipboardCheckIcon";
import { IdIcon } from "@/shared/ui/icons/IdIcon";
import { markStepAction } from "../../actions";
import { Block, SURFACE } from "./Block";

/** «Te toca»: los pasos de bienvenida que faltan y lo pendiente de cada módulo. */
export function Todo({ home }: { home: MemberHome }) {
  const { todo, pendingSteps, doneSteps, onboardingTermId } = home;
  if (pendingSteps.length === 0 && todo.length === 0) return null;
  return (
    <Block id="te-toca" title={tList("T-4890")[1]}>
      {pendingSteps.length > 0 && onboardingTermId ? (
        <PendingSteps steps={pendingSteps} termId={onboardingTermId} />
      ) : null}
      {todo.length > 0 ? <TodoList items={todo} /> : null}
      {doneSteps.length > 0 ? (
        <details className="text-secundario text-tinta-secundaria">
          <summary>{t("T-1677", { n: doneSteps.length })}</summary>
          <ul className="mt-2 flex list-none flex-col gap-1 p-0">
            {doneSteps.map((step) => (
              <li key={step.key}>{step.label}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </Block>
  );
}

function PendingSteps({ steps, termId }: { steps: MemberHome["pendingSteps"]; termId: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="etiqueta-corta text-tinta-secundaria">{t("T-066")}</p>
      <ol className={`flex list-none flex-col p-1 ${SURFACE}`}>
        {steps.map((step) => (
          <li
            key={step.key}
            className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
          >
            <span className="font-semibold text-titulo">{step.label}</span>
            <ActionForm action={markStepAction}>
              <input type="hidden" name="termId" value={termId} />
              <input type="hidden" name="stepKey" value={step.key} />
              <AdminSubmitButton
                type="submit"
                className={buttonClass({ variant: "secundaria", size: "compacto" })}
              >
                {t("T-377")}
              </AdminSubmitButton>
            </ActionForm>
          </li>
        ))}
      </ol>
    </div>
  );
}

const TODO_ICONS: Partial<Record<TodoItem["kind"], typeof IdIcon>> = {
  card: IdIcon,
  availability: CalendarEventIcon,
};

function TodoList({ items }: { items: TodoItem[] }) {
  const labels = tLabels("T-4891", TODO_KINDS);
  return (
    <ul className={`member-row-list flex list-none flex-col p-1 ${SURFACE}`}>
      {items.map((item) => {
        const Icon = TODO_ICONS[item.kind] ?? ClipboardCheckIcon;
        return (
          <li key={item.id}>
            <Link
              href={item.href}
              className="flex min-h-12 items-center gap-3 rounded-control px-3 py-2 text-titulo no-underline hover:bg-relleno"
            >
              <span className="member-todo-icon">
                <Icon size={21} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">
                  {labels[item.kind].replace("{asunto}", item.subject)}
                </span>
                {item.due ? (
                  <span className="text-secundario text-tinta-secundaria">
                    {t("T-4892", { fecha: formatDate(item.due) })}
                  </span>
                ) : null}
              </span>
              <ChevronRightIcon size={16} className="shrink-0 text-tinta-secundaria" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
