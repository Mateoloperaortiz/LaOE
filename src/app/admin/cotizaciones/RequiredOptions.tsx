/** Las opciones de un `<select required>`: arranca en un guion que no se puede elegir. */
export function RequiredOptions({ rows }: { rows: readonly { id: string; label: string }[] }) {
  return (
    <>
      <option value="" disabled>
        —
      </option>
      {rows.map((row) => (
        <option key={row.id} value={row.id}>
          {row.label}
        </option>
      ))}
    </>
  );
}
