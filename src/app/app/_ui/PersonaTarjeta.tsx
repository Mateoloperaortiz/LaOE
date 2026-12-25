import { committeeRolesLabel, type MembershipStatus, type RoleView } from "@/modules/people";
import { Insignia } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { mediaUrl } from "@/shared/lib/media";
import { initials } from "./initials";

// La tarjeta de una persona en el directorio y en los comités internos: nunca lleva correos ni
// celulares, y la foto solo con consentimiento.

const STATUS_CODES = [
  "ACTIVE",
  "ON_LEAVE",
  "HONORARY",
  "INACTIVE",
] as const satisfies readonly MembershipStatus[];

export function statusLabel(status: MembershipStatus): string {
  return tLabels("T-381", STATUS_CODES)[status] ?? status;
}

/** "{cargos} de {comité}" (T-370): todos los cargos vivos, con codirección; Miembro si no hay ninguno. */
export function roleInCommittee(
  item: { roleLabel: string; roles: readonly RoleView[] },
  committeeName: string,
): string {
  return t("T-370", {
    cargo: committeeRolesLabel(item.roles, item.roleLabel),
    comité: committeeName,
  });
}

function BadgeList({
  items,
  color,
  label,
}: {
  items: string[];
  color: "sky" | "naranja" | "azul" | "amarillo";
  label?: string;
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={label} className="flex list-none flex-wrap gap-2 p-0">
      {items.map((item) => (
        <li key={item}>
          <Insignia background={color}>{item}</Insignia>
        </li>
      ))}
    </ul>
  );
}

type Props = {
  name: string;
  photoId: string | null;
  status: MembershipStatus;
  /** Líneas ya formateadas, por ejemplo "General de A3". */
  committees: string[];
  appointments: string[];
  equipos?: string[];
  /** Reconocimientos publicados ("Destacado de agosto"), solo con consentimiento de directorio. */
  insignias?: string[];
  /** Insignias destacadas de la colección ("En parche · Nivel 1"), máximo tres (ADR-067). */
  destacadas?: string[];
};

export function PersonCard({
  name,
  photoId,
  status,
  committees,
  appointments,
  equipos: teams = [],
  insignias: recognitions = [],
  destacadas: featuredBadges = [],
}: Props) {
  return (
    <article className="member-directory-card flex flex-col gap-3 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-5">
      <div className="flex items-center gap-4">
        {photoId ? (
          // biome-ignore lint/performance/noImgElement: ADR-022, los bytes no atraviesan la app
          <img
            src={mediaUrl(photoId, 480)}
            alt={t("T-388", { nombre: name })}
            width={56}
            height={56}
            loading="lazy"
            className="size-14 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-oe-blue-soft font-bold text-oe-navy"
          >
            {initials(name)}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-display-md leading-tight">{name}</h3>
          {status !== "ACTIVE" ? (
            <span>
              <Insignia background="amarillo">{statusLabel(status)}</Insignia>
            </span>
          ) : null}
        </div>
      </div>
      <BadgeList items={committees} color="sky" />
      <BadgeList items={recognitions} color="naranja" />
      <BadgeList items={featuredBadges} color="azul" label={t("T-2502")} />
      {teams.length ? (
        <div className="flex flex-col gap-1">
          <p className="eyebrow text-xs text-tinta-suave">{t("T-2383")}</p>
          <ul className="m-0 list-none space-y-1 p-0 text-sm">
            {teams.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {appointments.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="eyebrow text-xs text-tinta-suave">{t("T-374")}</p>
          <BadgeList items={appointments} color="amarillo" />
        </div>
      ) : null}
    </article>
  );
}
