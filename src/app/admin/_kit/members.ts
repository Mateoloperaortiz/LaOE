/** Los integrantes que se pueden elegir en un formulario, por nombre. */
export function selectableMembers<Member extends { fullName: string; anonymized: boolean }>(
  members: readonly Member[],
): Member[] {
  return members
    .filter((member) => !member.anonymized)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));
}

/** Los integrantes como opciones de un selector. */
export function memberOptions(members: ReadonlyArray<{ personId: string; fullName: string }>) {
  return members.map((member) => ({ value: member.personId, label: member.fullName }));
}
