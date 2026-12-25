import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { LectorAsistencia } from "@/modules/participation/components/LectorAsistencia";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { buttonClass } from "@/shared/ui/Button";
import { IdIcon } from "@/shared/ui/icons/IdIcon";
import { QrcodeIcon } from "@/shared/ui/icons/QrcodeIcon";

// «Asistencia», el botón central de Mi OE (ADR-160 reglas 1 y 4): leer el QR de la ocasión, que abre
// la pantalla de registro de siempre (`/a/<id público>`, con su código rotativo si lo pide), o mostrar
// el carnet para que quien registra lo escanee. No lista ocasiones con enlace directo: el QR es la
// prueba de que la persona está ahí, y saltárselo cambiaría cómo se valida un registro.

export const metadata: Metadata = { title: tList("T-5052")[2] };

export default async function AttendancePage() {
  await requireActor("/app/asistencia");
  const [, , asistencia] = tList("T-5052");
  const [qrTitle, qrText] = tList("T-5054");
  const [carnetTitle, carnetText, carnetLink] = tList("T-5056");
  const [scan, stop, upload] = tList("T-5059");
  return (
    <div className="member-attendance mx-auto grid max-w-5xl items-start gap-5 md:grid-cols-2 md:gap-7">
      <header className="flex flex-col gap-1 md:col-span-2">
        <h1 className="titulo-pantalla">{asistencia}</h1>
        <p className="text-tinta-secundaria">{t("T-5053")}</p>
      </header>
      <section
        aria-labelledby="asistencia-qr"
        className="flex h-full flex-col gap-3 rounded-tarjeta bg-superficie p-4 sombra-flota sm:p-7"
      >
        <h2 id="asistencia-qr" className="titulo-seccion flex items-center gap-3">
          <QrcodeIcon size={28} className="shrink-0" />
          {qrTitle}
        </h2>
        <p className="text-secundario text-tinta-secundaria">{qrText}</p>
        <LectorAsistencia
          labels={{
            scan,
            stop,
            upload,
            cameraError: t("T-5060"),
            photoError: t("T-5061"),
            scanError: t("T-5062"),
            notOccasion: t("T-5055"),
          }}
        />
      </section>
      <section
        aria-labelledby="asistencia-carnet"
        className="flex h-full flex-col items-start gap-3 rounded-tarjeta bg-superficie p-4 sombra-flota sm:p-7"
      >
        <h2 id="asistencia-carnet" className="titulo-seccion flex items-center gap-3">
          <IdIcon size={28} className="shrink-0" />
          {carnetTitle}
        </h2>
        <p className="text-secundario text-tinta-secundaria">{carnetText}</p>
        <Link href="/app/carnet" className={buttonClass({ variant: "secundaria" })}>
          {carnetLink}
        </Link>
      </section>
    </div>
  );
}
