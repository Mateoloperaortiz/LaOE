import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOperator } from "@/app/_authz/occasion";
import { single } from "@/app/_lib/search";
import { loadHostMode } from "@/app/_reads/occasion-console";
import { FoundPeople } from "@/app/admin/_kit/FoundPeople";
import { RecordButton } from "@/app/admin/_kit/RecordForm";
import { type CheckInRow, getOccasion } from "@/modules/participation";
import { QrReader } from "@/modules/participation/components/QrReader";
import { type getPeopleByIds, personNameOf, type searchMembersByName } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { DecideCheckIn } from "../_ui/DecideCheckIn";
import { registerAction, scanAction } from "../actions";

// Modo anfitrión (ADR-035): móvil primero, buscar por nombre o escanear el carnet, que valida el
// servidor.

export async function generateMetadata({
  params,
}: PageProps<"/admin/ocasiones/[id]/anfitrion">): Promise<Metadata> {
  const { id } = await params;
  const occasion = await getOccasion(id);
  return { title: occasion ? t("T-614", { título: occasion.title }) : "" };
}

type People = Awaited<ReturnType<typeof getPeopleByIds>>;

function Scanner({ occasionId }: { occasionId: string }) {
  const [scan, stop, upload] = tList("T-616");
  const [queued, pending] = tList("T-5007");
  const [retry, retrying, uploaded] = tList("T-5221");
  const [rejectedTitle, dismissRejected, scannedAt] = tList("T-5222");
  return (
    <section aria-label={scan} className="flex flex-col gap-3">
      <QrReader
        labels={{
          scan,
          stop,
          upload,
          cameraError: t("T-617"),
          photoError: t("T-3256"),
          scanError: t("T-3251"),
        }}
        onScan={scanAction.bind(null, occasionId)}
        offline={{
          key: `oe.sin-senal.${occasionId}`,
          labels: {
            queued,
            pending,
            retry,
            retrying,
            uploaded,
            rejectedTitle,
            dismissRejected,
            scannedAt,
          },
        }}
      />
    </section>
  );
}

/** Buscar a un miembro por nombre y registrarlo sin carnet. */
function SearchByName({
  occasionId,
  q,
  results,
}: {
  occasionId: string;
  q: string;
  results: Awaited<ReturnType<typeof searchMembersByName>>;
}) {
  const [, register] = tList("T-598");
  return (
    <section aria-label={register} className="flex flex-col gap-3">
      <ActionForm
        key={q}
        action={`/admin/ocasiones/${occasionId}/anfitrion`}
        method="get"
        className="flex items-end gap-3"
      >
        <label className="flex flex-1 flex-col gap-1">
          <span className="eyebrow text-xs">{t("T-599")}</span>
          <input
            name="q"
            defaultValue={q}
            className="w-full rounded-xl border-2 border-borde bg-fondo px-3 py-3 text-lg text-tinta focus:border-titulo focus:outline-none"
          />
        </label>
        <AdminSubmitButton className="boton-secundario min-h-12">{t("T-250")}</AdminSubmitButton>
      </ActionForm>
      <FoundPeople q={q} people={results}>
        {(item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-borde bg-fondo px-4 py-3"
          >
            <span className="text-lg font-semibold">{item.fullName.trim()}</span>
            <RecordButton
              action={registerAction}
              hidden={{ occasionId, personId: item.id, back: "anfitrion" }}
              className="boton-primario min-h-12"
            >
              {register}
            </RecordButton>
          </li>
        )}
      </FoundPeople>
    </section>
  );
}

function PendingList({ pending, people }: { pending: CheckInRow[]; people: People }) {
  return (
    <section aria-labelledby="anfitrion-pendientes" className="flex flex-col gap-2">
      <h2 id="anfitrion-pendientes" className="eyebrow text-xs">
        {t("T-591")} · {pending.length}
      </h2>
      <ul className="flex list-none flex-col gap-2 p-0">
        {pending.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 rounded-xl border border-borde bg-fondo px-4 py-3"
          >
            <span className="text-lg font-semibold">{personNameOf(people, item.personId)}</span>
            <div className="admin-campo-acciones">
              <DecideCheckIn
                checkIn={item}
                decision="APPROVE"
                className="boton-primario"
                back="anfitrion"
              />
              <DecideCheckIn
                checkIn={item}
                decision="REJECT"
                className="boton-secundario"
                back="anfitrion"
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LatestList({ latest, people }: { latest: CheckInRow[]; people: People }) {
  return (
    <section aria-label={t("T-603")} className="flex flex-col gap-2">
      <h2 className="eyebrow text-xs">{t("T-603")}</h2>
      {latest.length === 0 ? (
        <p className="text-tinta-suave">{t("T-671")}</p>
      ) : (
        <ul className="flex list-none flex-col gap-1 p-0">
          {latest.map((item) => (
            <li key={item.id} className="border-borde border-b py-1">
              {t("T-621", {
                nombre: personNameOf(people, item.personId),
                hora: formatTime(item.at),
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function HostModePage({
  params,
  searchParams,
}: PageProps<"/admin/ocasiones/[id]/anfitrion">) {
  const { id } = await params;
  const search = await searchParams;
  const q = single(search.q).trim();
  const registeredName = single(search.nombre);
  const found = await requireOperator(id, `/admin/ocasiones/${id}/anfitrion`);
  if (!found) notFound();
  const { actor, occasion } = found;
  const { canRegister, results, latest, pending, people } = await loadHostMode(actor, occasion, q);
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link href={`/admin/ocasiones/${id}`} className="text-sm underline">
          {t("T-584", { título: occasion.title })}
        </Link>
        <h1 className="text-display-lg">{t("T-614", { título: occasion.title })}</h1>
        <p>{t("T-615")}</p>
        {registeredName ? (
          <output className="block rounded-xl bg-oe-yellow-soft px-4 py-3 font-semibold text-oe-navy">
            {t("T-602", { nombre: registeredName })}
          </output>
        ) : null}
        <ErrorNotice>{single(search.error)}</ErrorNotice>
      </header>

      {canRegister ? (
        <>
          <Scanner occasionId={id} />
          <SearchByName occasionId={id} q={q} results={results} />
        </>
      ) : (
        <p className="rounded-xl border border-borde bg-fondo px-4 py-3">{t("T-620")}</p>
      )}

      {pending.length > 0 ? <PendingList pending={pending} people={people} /> : null}
      <LatestList latest={latest} people={people} />
    </div>
  );
}
