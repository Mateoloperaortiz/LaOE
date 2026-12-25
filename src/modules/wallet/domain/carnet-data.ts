import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { getCarnetCredential } from "@/modules/identity";
import {
  committeeRolesLabel,
  getMembershipRef,
  getMyMembership,
  getPersonRecord,
  getWalletMemberState,
} from "@/modules/people";
import { getTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type { CarnetData } from "./pass-pure";

/** Solo lee: ni un refresco ni una visita al carnet crean credenciales o pases. */
export async function loadCarnetData(
  personId: string,
  exec: Executor = getDb(),
  now = new Date(),
): Promise<CarnetData> {
  const state = await getWalletMemberState(exec, personId);
  const credential = await getCarnetCredential(personId, exec);
  if (
    !state ||
    state.anonymizedAt ||
    state.status === "INACTIVE" ||
    !credential ||
    credential.walletEpoch !== state.walletEpoch
  ) {
    throw new DomainError(t("T-1207"));
  }
  const person = await getPersonRecord(personId, exec);
  const membershipRef = await getMembershipRef(personId, exec);
  const myMembership = await getMyMembership(personId, exec, now);
  if (!person || !membershipRef) {
    throw new DomainError(t("T-032"));
  }
  const firstTerm = await getTerm(membershipRef.firstTermId, exec);
  return {
    personId,
    fullName:
      person.fullName?.trim() || [person.firstName, person.lastName].filter(Boolean).join(" "),
    committees: myMembership.committees.map((item) => ({
      name: item.committeeName,
      role: committeeRolesLabel(item.roles, item.roleLabel),
    })),
    term: myMembership.term ? { id: myMembership.term.id, code: myMembership.term.code } : null,
    firstTermCode: firstTerm?.code ?? null,
    token: credential.token,
    walletEpoch: credential.walletEpoch,
    revision: credential.revision,
  };
}
