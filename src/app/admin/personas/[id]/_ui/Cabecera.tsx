import type { ActorPermission } from "@/modules/identity";
import {
  committeeRolesLabel,
  type MyMembershipView,
  type Person360,
  partitionRoleHistory,
  type TagRow,
} from "@/modules/people";
import { stageCell, statusCell } from "@/modules/people/admin";
import { RoleHistoryList } from "@/modules/people/components/RoleHistoryList";
import { AdminActionsMenu } from "@/shared/admin-kit/AdminActionsMenu";
import { Dato } from "@/shared/admin-kit/AdminFields";
import { Insignia } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { permissionLabel, type Tab } from "./etiquetas";
import { fullName, liveMembership, personHref } from "./person";

type HeaderAction = { label: string; href: string; warm?: boolean };

/**
 * Lo que se puede hacer hoy con la persona, en el orden de T-433: lo de todos los días a la vista y
 * el resto en el menú. Anonimizada, solo quedan los pasos de la membresía viva y sus permisos.
 */
function headerActions(data: Person360): { primary: HeaderAction[]; secondary: HeaderAction[] } {
  const { person, membership } = data;
  const [editar, estado, baja, reactivar, anonimizar, nota, tarea, etiquetas, permisos] =
    tList("T-433");
  const open = (
    when: boolean,
    label: string,
    tab: Tab,
    accion: string,
    warm = false,
  ): HeaderAction[] =>
    when ? [{ label, href: personHref(person.id, tab, { accion }), warm }] : [];
  const editable = person.anonymizedAt === null;
  const live = liveMembership(data) !== null;
  return {
    primary: [
      ...open(isAdmissible(data), t("T-983"), "membresia", "alta", true),
      ...open(editable, editar, "datos", "editar"),
      ...open(editable, nota, "linea", "nota"),
      ...open(editable, tarea, "tareas", "tarea"),
    ],
    secondary: [
      ...open(live, estado, "membresia", "estado"),
      ...open(live, baja, "membresia", "baja"),
      ...open(editable && membership !== null && !live, reactivar, "membresia", "reactivar"),
      ...open(editable && person.deletionRequestedAt !== null, anonimizar, "datos", "anonimizar"),
      ...open(editable, etiquetas, "resumen", "etiquetas"),
      { label: permisos, href: `/admin/permisos?q=${encodeURIComponent(person.email)}` },
    ],
  };
}

/** Un estudiante sin membresía: darlo de alta es su siguiente paso (ADR-037, ADR-056). */
function isAdmissible({ person, membership }: Person360): boolean {
  return person.anonymizedAt === null && membership === null && person.kind === "STUDENT";
}

/** Quién es, en qué está y qué se puede hacer con ella. */
export function Cabecera({
  data,
  my,
  permissions,
  committeeNames,
  tags,
}: {
  data: Person360;
  my: MyMembershipView;
  permissions: ActorPermission[];
  committeeNames: Map<string, string>;
  tags: TagRow[];
}) {
  const { person, membership } = data;
  const { current } = partitionRoleHistory(
    data.roleHistory,
    my.term,
    liveMembership(data) !== null,
  );
  const [correo, celular, programa, ingreso] = tList("T-511");
  const stage = stageCell(person.stage);
  const status = membership && statusCell(membership.status);
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-display-lg">{fullName(person) || person.firstName}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Insignia fondo={stage.badge}>{stage.text}</Insignia>
            {status ? <Insignia fondo={status.badge}>{status.text}</Insignia> : null}
            {permissions.map((item) => (
              <Insignia key={`${item.code}-${item.committeeId ?? ""}`} fondo="navy">
                {permissionLabel(item, committeeNames)}
              </Insignia>
            ))}
            {tags.length === 0 ? (
              <span className="text-xs text-tinta-suave">{t("T-467")}</span>
            ) : (
              tags.map((tag) => (
                <Insignia key={tag.id} fondo="cream">
                  {tag.name}
                </Insignia>
              ))
            )}
          </div>
        </div>
        <Actions data={data} />
      </div>
      <dl className="grid gap-4 rounded-xl border border-borde bg-fondo p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Dato etiqueta={correo} valor={person.email} />
        <Dato etiqueta={celular} valor={person.phone} />
        <Dato etiqueta={programa} valor={person.program} />
        <Dato
          etiqueta={ingreso.replace("{término}", "").trim()}
          valor={membership?.firstTermCode}
        />
      </dl>
      <CurrentCommittees committees={my.committees} admissible={isAdmissible(data)} />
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
  committees: MyMembershipView["committees"];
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
              <Insignia fondo={item.isLeadership ? "naranja" : "sky"}>
                {item.committeeName} · {committeeRolesLabel(item.roles, item.roleLabel)}
              </Insignia>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
