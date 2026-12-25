import type { ClosingWorld, Profile } from "./closing-world";

/** Con qué llega cada persona al cierre: la que continúa y cada salida, sola y de a dos causas. */
export const CLOSING_ARRIVALS = {
  continues: { name: "continúa", profile: { level: "MEETS" } },
  noCommittee: { name: "sin comité", profile: { level: "BELOW" } },
  mandatoryLost: { name: "asamblea perdida", profile: { level: "MEETS", attends: false } },
  sanctions: { name: "sanciones", profile: { level: "MEETS", sanctioned: true } },
  mandatoryLostAndNoCommittee: {
    name: "asamblea perdida y sin comité",
    profile: { level: "BELOW", attends: false },
  },
  sanctionsAndNoCommittee: {
    name: "sanciones y sin comité",
    profile: { level: "BELOW", sanctioned: true },
  },
  mandatoryLostAndSanctions: {
    name: "asamblea perdida y sanciones",
    profile: { level: "MEETS", attends: false, sanctioned: true },
  },
} as const satisfies Record<string, { name: string; profile: Profile }>;

interface ClosingDrift {
  name: string;
  applies: (profile: Profile) => boolean;
  apply: (world: ClosingWorld, personId: string) => Promise<unknown>;
}

/** Lo que puede cambiar después de confirmar, cada cosa con su comando y solo para quien aplica. */
export const CLOSING_DRIFTS = {
  none: { name: "nada cambia", applies: () => true, apply: async () => {} },
  requirementAdjusted: {
    name: "le ajustan el requisito",
    applies: () => true,
    apply: (world, personId) => world.adjustRequirement(personId),
  },
  majorRevoked: {
    name: "le revocan la falta grave",
    applies: (profile) => profile.sanctioned === true,
    apply: (world, personId) => world.revokeMajor(personId),
  },
  sanctionedLater: {
    name: "lo sancionan después",
    applies: (profile) => !profile.sanctioned,
    apply: (world, personId) => world.sanction(personId),
  },
  committeeStopsMeeting: {
    name: "su comité deja de cumplir",
    applies: (profile) => profile.level === "MEETS",
    apply: (world, personId) => world.setLevel(personId, "BELOW"),
  },
  committeeStartsMeeting: {
    name: "su comité pasa a cumplir",
    applies: (profile) => profile.level === "BELOW",
    apply: (world, personId) => world.setLevel(personId, "MEETS"),
  },
} satisfies Record<string, ClosingDrift>;
