export function selectableMembers<Member extends { fullName: string; anonymized: boolean }>(
  members: readonly Member[],
): Member[] {
  return members
    .filter((member) => !member.anonymized)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));
}

export function memberOptions(members: ReadonlyArray<{ personId: string; fullName: string }>) {
  return members.map((member) => ({ value: member.personId, label: member.fullName }));
}
