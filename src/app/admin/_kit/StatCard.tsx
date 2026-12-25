/** Una cifra del término con su rótulo; va dentro de un `<dl>`. */
export function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-cartel)] border border-borde bg-fondo p-4">
      <dt className="eyebrow text-xs">{label}</dt>
      <dd className="font-display text-display-lg leading-none">{value}</dd>
    </div>
  );
}
