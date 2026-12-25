/** La fecha UTC de dentro de `days` días (o de hace, si es negativo), como `AAAA-MM-DD`. */
export function dateIn(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
