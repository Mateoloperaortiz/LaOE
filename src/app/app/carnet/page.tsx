import type { Metadata } from "next";
import QRCode from "qrcode";
import { isDownloadPending } from "@/app/_lib/download";
import { getCarnetMetadata, issueCarnet, requireActor } from "@/modules/identity";
import { canParticipate, getMyMembership, getPersonRecord } from "@/modules/people";
import { listPassesFor } from "@/modules/wallet";
import { Elemento } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice } from "@/shared/ui/Notice";
import { cargoEnComite } from "../_ui/PersonaTarjeta";
import { Wallets } from "./_ui/Wallets";

// Carnet (ADR-034): un QR con el token firmado de 24 horas, que lee la consola del anfitrión.

export const metadata: Metadata = { title: t("T-131") };

export default async function CarnetPage({ searchParams }: PageProps<"/app/carnet">) {
  const actor = await requireActor("/app/carnet");
  if (!canParticipate(actor.membershipStatus)) {
    return (
      <div className="flex max-w-2xl flex-col items-start gap-6">
        <h1>{t("T-131")}</h1>
        <p>{t("T-2042")}</p>
        <Link href="/app" className="boton-secundario">
          {t("T-2043")}
        </Link>
      </div>
    );
  }
  const params = await searchParams;
  const saved = params.guardado === "carnet";
  const { error } = params;
  const downloadPending = isDownloadPending(params);
  const [mine, who, credential, passes] = await Promise.all([
    getMyMembership(actor.personId),
    getPersonRecord(actor.personId),
    getCarnetMetadata(actor.personId),
    listPassesFor(actor.personId),
  ]);
  const carnet = await issueCarnet(actor.personId);
  const svg = await QRCode.toString(carnet.token, {
    type: "svg",
    margin: 4,
    errorCorrectionLevel: "M",
  });
  const [organizacion] = tList("T-220");
  const comites = mine.committees.map((item) => cargoEnComite(item, item.committeeName));
  return (
    <div className="member-carnet mx-auto flex max-w-2xl flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="titulo-pantalla">{t("T-131")}</h1>
        <p className="text-secundario text-tinta-secundaria">{t("T-132")}</p>
      </header>
      <section className="member-ticket" data-capa="marca" aria-labelledby="member-name">
        <figure data-token={carnet.token}>
          <div
            role="img"
            aria-label={t("T-400")}
            className="member-ticket-qr [&_svg]:size-full"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generado en servidor por `qrcode`, sin datos externos
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <figcaption className="text-sm font-semibold">
            {t("T-401", { fecha: formatDateTime(carnet.expiresAt) })}
          </figcaption>
        </figure>
        <div className="member-ticket-info">
          <Elemento tipo="destello" className="size-9 text-oe-yellow" />
          <h2 id="member-name">{who?.fullName?.trim() || actor.name}</h2>
          <p>{comites.length > 0 ? comites.join(" · ") : t("T-402")}</p>
          <p className="text-sm">
            {organizacion}
            {mine.term ? ` · ${mine.term.code}` : null}
          </p>
        </div>
      </section>
      <Wallets credential={credential} passes={passes} termId={mine.term?.id ?? null}>
        <DoneNotice look="small">{saved ? t("T-1195") : null}</DoneNotice>
        <DoneNotice look="small">{downloadPending ? t("T-3211") : null}</DoneNotice>
        {error === "google" || error === "apple" ? (
          <p role="alert" className="rounded-xl bg-oe-orange px-4 py-3 text-sm text-oe-navy">
            {t(error === "google" ? "T-1208" : "T-1216")}
          </p>
        ) : null}
      </Wallets>
    </div>
  );
}
