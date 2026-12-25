import Image from "next/image";
import type { ReactNode } from "react";
import type { getCarnetMetadata } from "@/modules/identity";
import { isStalePass, type listPassesFor, walletAvailability } from "@/modules/wallet";
import { AppleWalletLink } from "@/modules/wallet/components/AppleWalletLink";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { revokeCarnetAction } from "../actions";

const BADGE_LINK =
  "inline-flex min-h-12 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo";

/** El carnet en las billeteras del teléfono; `children` son los avisos de lo que se acaba de hacer. */
export function Wallets({
  credential,
  passes,
  termId,
  children,
}: {
  credential: Awaited<ReturnType<typeof getCarnetMetadata>>;
  passes: Awaited<ReturnType<typeof listPassesFor>>;
  termId: string | null;
  children: ReactNode;
}) {
  const available = walletAvailability();
  if (!available.apple && !available.google && !credential && passes.length === 0) return null;
  const apple = passes.find((pass) => pass.platform === "APPLE");
  const google = passes.find((pass) => pass.platform === "GOOGLE");
  const staleAppleSince =
    apple?.lastIssuedAt && isStalePass(apple, credential, termId) ? apple.lastIssuedAt : null;
  const googlePending =
    google && !google.revokedAt && (!google.issuedAt || isStalePass(google, credential, termId));
  return (
    <section
      id="billeteras"
      aria-labelledby="billeteras-titulo"
      className="flex max-w-2xl flex-col gap-5 border-t border-borde pt-6"
    >
      <h2 id="billeteras-titulo" className="text-display-md">
        {t("T-1189")}
      </h2>
      {available.apple || available.google ? <p className="max-w-prose">{t("T-1190")}</p> : null}
      {children}
      {staleAppleSince ? (
        <output className="block rounded-xl border border-borde bg-fondo-suave px-4 py-3 text-sm">
          {t("T-1196", { fecha: formatDateTime(staleAppleSince) })}
        </output>
      ) : null}
      {googlePending ? (
        <output className="block text-sm text-tinta-suave">{t("T-1218")}</output>
      ) : null}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        {available.apple ? (
          <WalletOption help={t("T-1215")}>
            <AppleWalletLink className={BADGE_LINK}>
              <WalletBadge src="/wallet/apple-wallet-badge.svg" alt={t("T-1191")} />
            </AppleWalletLink>
          </WalletOption>
        ) : null}
        {available.google ? (
          <WalletOption help={t("T-1214")}>
            <a href="/api/wallet/google" className={BADGE_LINK}>
              <WalletBadge src="/wallet/google-wallet-badge.svg" alt={t("T-1192")} />
            </a>
          </WalletOption>
        ) : null}
      </div>
      {credential ? (
        <details className="rounded-xl border border-borde p-4">
          <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-titulo">
            {t("T-1193")}
          </summary>
          <ActionForm action={revokeCarnetAction} className="mt-4 flex flex-col items-start gap-4">
            <input type="hidden" name="confirm" value="1" />
            <p className="max-w-prose text-sm">{t("T-1194")}</p>
            <button type="submit" className="boton-secundario text-sm">
              {t("T-1193")}
            </button>
          </ActionForm>
        </details>
      ) : null}
    </section>
  );
}

function WalletOption({ help, children }: { help: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
      {children}
      <p className="max-w-prose text-sm text-tinta-suave">{help}</p>
    </div>
  );
}

function WalletBadge({ src, alt }: { src: string; alt: string }) {
  return (
    <Image
      src={src}
      alt={alt}
      width={196}
      height={60}
      unoptimized
      className="h-12 w-auto max-w-full object-contain"
    />
  );
}
