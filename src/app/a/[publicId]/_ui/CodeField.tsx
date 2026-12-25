import { t } from "@/shared/copy";

export function CodeField({ code, error }: { code: string; error: string | null }) {
  return (
    <label className="flex flex-col gap-1 text-base font-semibold">
      <span>{t("T-098")}</span>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        defaultValue={code}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "codigo-error" : undefined}
        className="px-4 py-3 text-2xl tracking-[0.3em]"
      />
      {error ? (
        <span id="codigo-error" className="text-sm font-normal">
          {error}
        </span>
      ) : null}
    </label>
  );
}
