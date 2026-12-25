export type ReturnLoan = { id: string; endsAt: string };
export const reminderTime = (endsAt: string) => Date.parse(endsAt) - 30 * 60 * 1000;

/** La casa incluye en outstanding los préstamos propios hasta su devolución completa. */
export function returnSchedule(
  selected: readonly string[],
  outstanding: ReturnLoan[],
  scheduled: ReadonlyMap<string, unknown>,
  now: number,
) {
  const active = new Map(outstanding.map((loan) => [loan.id, loan]));
  const keep: string[] = [];
  const schedule: ReturnLoan[] = [];
  const cancel: string[] = [];
  for (const id of selected) {
    const loan = active.get(id);
    if (!loan) {
      cancel.push(id);
      continue;
    }
    keep.push(id);
    if (scheduled.get(id) === loan.endsAt) continue;
    if (reminderTime(loan.endsAt) > now) schedule.push(loan);
    else if (scheduled.has(id)) cancel.push(id);
  }
  return { keep, schedule, cancel };
}
