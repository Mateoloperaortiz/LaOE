import type { ActorPermission } from "@/modules/identity";
import {
  type CurrentMembership,
  committeeRolesLabel,
  type Person360,
  type TagRow,
} from "@/modules/people";
import { membershipStatusCell, stageCell } from "@/modules/people/admin";
import { RoleHistoryList } from "@/modules/people/components/RoleHistoryList";
import { AdminActionsMenu } from "@/shared/admin-kit/AdminActionsMenu";
import { AdminFact } from "@/shared/admin-kit/AdminFields";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { fullName, liveMembership, personHref, roleHistoryOf } from "./person";
import { permissionLabel, type Tab } from "./person-tabs";

type HeaderAction = { label: string; href: string; warm?: boolean };

/**
 * Lo que se puede hacer hoy con la persona, en el orden de T-433: lo de todos los días a la vista y
 * el resto en el menú. Anonimizada, solo quedan los pasos de la membresía viva y sus permisos.
 */
function headerActions(data: Person360): { primary: HeaderAction[]; secondary: HeaderAction[] } {
  const { person, membership } = data;
  const [edit, changeStatus, endMembership, reactivate, anonymize, note, task, tags, permissions] =
    tList("T-433");
  const link = (label: string, tab: Tab, action: string): HeaderAction => ({
    label,
    href: personHref(person.id, tab, { accion: action }),
  });
  const editable = person.anonymizedAt === null;
  const primary: HeaderAction[] = [];
  const secondary: HeaderAction[] = [];
  if (isAdmissible(data)) {
    primary.push({ ...link(t("T-983"), "membresia", "alta"), warm: true });
  }
  if (editable) {
    primary.push(
      link(edit, "datos", "editar"),
      link(note, "linea", "nota"),
      link(task, "tareas", "tarea"),
    );
  }
  if (liveMembership(data)) {
    secondary.push(
      link(changeStatus, "membresia", "estado"),
      link(endMembership, "membresia", "baja"),
    );
  } else if (editable && membership) {
    secondary.push(link(reactivate, "membresia", "reactivar"));
  }
  if (editable && person.deletionRequestedAt) {
    secondary.push(link(anonymize, "datos", "anonimizar"));
  }
  if (editable) {
    secondary.push(link(tags, "resumen", "etiquetas"));
  }
  secondary.push({
    label: permissions,
    href: `/admin/permisos?q=${encodeURIComponent(person.email)}`,
  });
  return { primary, secondary };
}

/** Un estudiante sin membresía: darlo de alta es su siguiente paso (ADR-037, ADR-056). */
function isAdmissible({ person, membership }: Person360): boolean {
  return person.anonymizedAt === null && membership === null && person.kind === "STUDENT";
}

/** Quién es, en qué está y qué se puede hacer con ella. */
export function PersonHeader({
  data,
  currentMembership,
  permissions,
  committeeNames,
  tags,
}: {
  data: Person360;
  currentMembership: CurrentMembership;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  tags: TagRow[];
}) {
  const { person, membership } = data;
  const { current } = roleHistoryOf(data, currentMembership);
  const [email, phone, program, joined] = tList("T-511");
  const stage = stageCell(person.stage);
  const status = membership && membershipStatusCell(membership.status);
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{fullName(person)}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Insignia background={stage.badge}>{stage.text}</Insignia>
            {status ? <Insignia background={status.badge}>{status.text}</Insignia> : null}
            {permissions.map((item) => (
              <Insignia key={`${item.code}-${item.committeeId ?? ""}`} background="navy">
                {permissionLabel(item, committeeNames)}
              </Insignia>
            ))}
            {tags.length === 0 ? (
              <span className="text-xs text-tinta-suave">{t("T-467")}</span>
            ) : (
              tags.map((tag) => (
                <Insignia key={tag.id} background="cream">
                  {tag.name}
                </Insignia>
              ))
            )}
          </div>
        </div>
        <Actions data={data} />
      </div>
      <dl className="grid gap-4 rounded-xl border border-borde bg-fondo p-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminFact label={email} value={person.email} />
        <AdminFact label={phone} value={person.phone} />
        <AdminFact label={program} value={person.program} />
        <AdminFact
          label={joined.replace("{término}", "").trim()}
          value={membership?.firstTermCode}
        />
      </dl>
      <CurrentCommittees
        committees={currentMembership.committees}
        admissible={isAdmissible(data)}
      />
      {current.length > 0 ? (
        <section aria-label={t("T-374")} className="flex flex-col gap-3">
          <h2 className="text-base font-semibold text-titulo">{t("T-374")}</h2>
          <RoleHistoryList entries={current} showTerm={false} />
        </section>
      ) : null}
    </header>
  );
}

function Actions({ data }: { data: Person360 }) {
  const { primary, secondary } = headerActions(data);
  return (
    <nav aria-label={t("T-1500")} className="flex flex-wrap items-start gap-2">
      {primary.map((action) => (
        <Link
          key={action.href}
          href={action.href}
          className={`${action.warm ? "boton-calido" : "boton-secundario"} min-h-10 px-4 py-2 text-sm`}
        >
          {action.label}
        </Link>
      ))}
      <AdminActionsMenu label={t("T-1500")}>
        {secondary.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-fondo-suave focus-visible:bg-fondo-suave"
          >
            {action.label}
          </Link>
        ))}
      </AdminActionsMenu>
    </nav>
  );
}

function CurrentCommittees({
  committees,
  admissible,
}: {
  committees: CurrentMembership["committees"];
  admissible: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="eyebrow text-xs text-tinta-suave">{t("T-431")}</p>
      <ul className="flex list-none flex-wrap gap-2 p-0">
        {committees.length === 0 ? (
          <li className="text-sm text-tinta-suave">{t(admissible ? "T-1053" : "T-402")}</li>
        ) : (
          committees.map((item) => (
            <li key={item.id}>
              <Insignia background={item.isLeadership ? "naranja" : "sky"}>
                {item.committeeName} · {committeeRolesLabel(item.roles, item.roleLabel)}
              </Insignia>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
