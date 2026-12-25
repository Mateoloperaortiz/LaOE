import type { ReactNode } from "react";
import { RecordButton } from "@/app/admin/_kit/RecordForm";
import type {
  listCardsByOrganization,
  listContacts,
  listOrganizationInteractions,
  TaskRow,
} from "@/modules/crm";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { formatMoney } from "@/shared/lib/money";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { removeContactAction, setPrimaryAction } from "../actions";

type Rows<List extends (id: string) => Promise<unknown>> = Awaited<ReturnType<List>>;
type Contacts = Rows<typeof listContacts>;

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: ReactNode;
  /** Lo que va al lado del título. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = (
    <h2 id={id} className="text-display-md">
      {title}
    </h2>
  );
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      {action ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}

function PanelLink({
  organizationId,
  accion,
  look = "boton-secundario",
  children,
}: {
  organizationId: string;
  accion: string;
  look?: "boton-secundario" | "boton-calido";
  children: ReactNode;
}) {
  return (
    <Link
      href={`/admin/organizaciones/${organizationId}?accion=${accion}`}
      className={`${look} min-h-10 px-4 py-2 text-sm`}
    >
      {children}
    </Link>
  );
}

export function ContactsSection({
  organizationId,
  contacts,
}: {
  organizationId: string;
  contacts: Contacts;
}) {
  const [add, link] = tList("T-954");
  return (
    <Section
      id="contactos"
      title={
        <>
          {tList("T-951")[0]} · {contacts.length}
        </>
      }
      action={
        <div className="flex flex-wrap gap-2">
          <PanelLink organizationId={organizationId} accion="contacto" look="boton-calido">
            {add}
          </PanelLink>
          <PanelLink organizationId={organizationId} accion="vincular">
            {link}
          </PanelLink>
        </div>
      }
    >
      {contacts.length === 0 ? (
        <p className="text-tinta-suave">{t("T-955")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-3 p-0">
          {contacts.map((contact) => (
            <ContactItem key={contact.id} organizationId={organizationId} contact={contact} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function ContactItem({
  organizationId,
  contact,
}: {
  organizationId: string;
  contact: Contacts[number];
}) {
  const ids = { organizationId, personId: contact.personId };
  return (
    <li className="flex flex-col gap-2 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/personas/${contact.personId}`} className="font-semibold underline">
            {contact.fullName}
          </Link>
          {contact.isPrimary ? <Insignia fondo="amarillo">{t("T-958")}</Insignia> : null}
        </div>
        <p className="text-sm text-tinta-suave">
          {contact.email}
          {contact.role ? ` · ${contact.role}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {contact.isPrimary ? null : (
          <RecordButton action={setPrimaryAction} hidden={ids}>
            {t("T-958")}
          </RecordButton>
        )}
        <RecordButton action={removeContactAction} hidden={ids}>
          {tList("T-954")[2]}
        </RecordButton>
      </div>
    </li>
  );
}

export function TimelineSection({
  organizationId,
  interactions,
}: {
  organizationId: string;
  interactions: Rows<typeof listOrganizationInteractions>;
}) {
  return (
    <Section
      id="linea"
      title={tList("T-951")[1]}
      action={
        <PanelLink organizationId={organizationId} accion="nota">
          {tList("T-456")[0]}
        </PanelLink>
      }
    >
      {interactions.length === 0 ? (
        <p className="text-tinta-suave">{t("T-960")}</p>
      ) : (
        <ol className="flex list-none flex-col gap-3 p-0">
          {interactions.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 border-borde border-t pt-3 first:border-t-0 first:pt-0"
            >
              <p className="font-semibold">{item.summary}</p>
              {item.body ? <p className="whitespace-pre-line text-sm">{item.body}</p> : null}
              <p className="text-xs text-tinta-suave">
                {formatDateTime(item.occurredAt)}
                {item.actorName ? ` · ${item.actorName}` : ""}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

export function TasksSection({
  organizationId,
  tasks,
}: {
  organizationId: string;
  tasks: readonly TaskRow[];
}) {
  return (
    <Section
      id="tareas"
      title={tList("T-951")[2]}
      action={
        <PanelLink organizationId={organizationId} accion="tarea">
          {t("T-251")}
        </PanelLink>
      }
    >
      {tasks.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1059")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {tasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span
                className={
                  task.status === "DONE" ? "text-tinta-suave line-through" : "font-semibold"
                }
              >
                {task.title}
              </span>
              <span className="text-tinta-suave">
                {task.assigneeName ?? tList("T-463")[1]}
                {task.dueAt ? ` · ${formatDateTime(task.dueAt)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function CardsSection({ cards }: { cards: Rows<typeof listCardsByOrganization> }) {
  return (
    <Section id="tarjetas" title={tList("T-951")[3]}>
      {cards.length === 0 ? (
        <p className="text-tinta-suave">{t("T-959")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-2 p-0 text-sm">
          {cards.map((card) => (
            <li key={card.id} className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/admin/pipelines/${card.pipelineId}?tarjeta=${card.id}`}
                className="font-semibold underline"
              >
                {card.title}
              </Link>
              <span className="text-tinta-suave">
                {card.pipelineName} · {card.stageName}
                {card.amount !== null ? ` · ${formatMoney(card.amount)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
