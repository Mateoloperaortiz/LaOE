import type { ReactNode } from "react";
import { LogoOE, ThemeToggle } from "@/shared/brand";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ArrowLeftIcon } from "@/shared/ui/icons/ArrowLeftIcon";

export function SignIn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="sign-in">
      <div className="sign-in-tools">
        <Link
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-titulo no-underline hover:underline"
          href="/"
        >
          <ArrowLeftIcon />
          {t("T-5554")}
        </Link>
        <ThemeToggle etiquetas={tList("T-034")} />
      </div>
      <div className="sign-in-content">
        <div className="sign-in-heading">
          <LogoOE height={76} />
          <h1>{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
