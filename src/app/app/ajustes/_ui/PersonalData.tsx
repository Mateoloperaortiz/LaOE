import { MEDIA_LIMITS, PHOTO_MAX_BYTES } from "@/modules/content";
import type { Actor } from "@/modules/identity";
import type { getPersonRecord } from "@/modules/people";
import { PhotoUploader } from "@/modules/people/components/PhotoUploader";
import { t } from "@/shared/copy";
import { formatDay } from "@/shared/lib/dates";
import { setPhotoAction } from "../actions";
import { ContactForm } from "../SettingsForms";

type PersonRecord = Awaited<ReturnType<typeof getPersonRecord>>;

export function PersonalData({ actor, who }: { actor: Actor; who: PersonRecord }) {
  return (
    <>
      <p className="max-w-prose">{t("T-134")}</p>
      <PhotoUploader
        currentAssetId={who?.photoAssetId ?? null}
        allowedTypes={[...MEDIA_LIMITS.types]}
        minBytes={MEDIA_LIMITS.minBytes}
        maxBytes={PHOTO_MAX_BYTES}
        labels={{
          field: t("T-403"),
          button: t("T-1620"),
          choose: t("T-1621"),
          replace: t("T-1622"),
          clear: t("T-1623"),
          selected: t("T-1624"),
          preview: t("T-1625"),
          removing: t("T-1626"),
          removed: t("T-1627"),
          help: t("T-408"),
          remove: t("T-409"),
          uploading: t("T-359"),
          done: t("T-360"),
          errorFile: t("T-419"),
          errorUpload: t("T-363"),
          alt: t("T-388", { nombre: actor.name }),
        }}
        onChange={setPhotoAction}
      />
      <ContactForm
        email={actor.email}
        phone={who?.phone ?? ""}
        personalEmail={who?.personalEmail ?? ""}
        cardUid={who?.cardUid ?? ""}
      />
      <section aria-labelledby="datos-oe-titulo" className="flex max-w-xl flex-col gap-3">
        <h3 id="datos-oe-titulo" className="font-bold">
          {t("T-2014")}
        </h3>
        <p className="text-sm text-tinta-suave">{t("T-2015")}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            [t("T-2010"), who?.documentType],
            [t("T-2011"), who?.documentNumber],
            [t("T-2012"), who?.epikId],
            [t("T-2013"), who?.birthDate ? formatDay(who.birthDate) : null],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-tinta-suave">{label}</dt>
              <dd className="mt-1 break-words font-semibold">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
