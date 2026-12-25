import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { enqueueEvent, type Tx } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { walletSync } from "@/domain-events/wallet";
import { getEnv } from "@/env";
import { getCarnetCredential, getOrCreateCarnetCredential } from "@/modules/identity";
import { canParticipate, getWalletMemberState, type MembershipStatus } from "@/modules/people";
import type { GoogleTransport } from "@/shared/adapters/google-auth";
import {
  googleWalletRequest,
  isGoogleWalletConfigured,
  setGoogleWalletTransportForTests,
  signSaveJwt,
} from "@/shared/adapters/google-wallet";
import { WalletError } from "@/shared/adapters/wallet-error";
import { walletPass } from "../schema";
import { loadCarnetData } from "./carnet-data";
import { issueError } from "./failure";
import {
  buildGoogleClass,
  buildGoogleObject,
  buildGoogleTombstone,
  buildSaveClaims,
  type CarnetData,
  googleIdentifiers,
} from "./pass-pure";
import { recordPassIssued } from "./passes";

let classMemo: { id: string; ready: Promise<void> } | undefined;

function googleConfig() {
  const env = getEnv();
  if (!env.GOOGLE_WALLET_ISSUER_ID || !env.GOOGLE_WALLET_SA_EMAIL || !isGoogleWalletConfigured()) {
    throw new WalletError("NOT_CONFIGURED", "Google Wallet no está configurado");
  }
  return {
    issuerId: env.GOOGLE_WALLET_ISSUER_ID,
    serviceAccountEmail: env.GOOGLE_WALLET_SA_EMAIL,
    classSuffix: env.GOOGLE_WALLET_CLASS_SUFFIX,
    appUrl: env.APP_URL,
  };
}

function assertAccepted(status: number): void {
  if (status < 200 || status >= 300) {
    // Nunca incluir el cuerpo remoto: puede repetir nombre, QR o claves.
    throw new WalletError("PROVIDER_HTTP", `Google Wallet respondió HTTP ${status}`, status);
  }
}

type RemoteCollection = "genericClass" | "genericObject";

const remotePath = (collection: RemoteCollection, id: string) =>
  `/${collection}/${encodeURIComponent(id)}`;

/** Crea el recurso remoto o lo actualiza; una carrera al crearlo responde 409 y termina actualizando. */
async function upsertRemote(
  collection: RemoteCollection,
  id: string,
  body: unknown,
  update: "PATCH" | "PUT",
): Promise<void> {
  const path = remotePath(collection, id);
  const existing = await googleWalletRequest("GET", path);
  if (existing.status === 404) {
    const inserted = await googleWalletRequest("POST", `/${collection}`, body);
    if (inserted.status !== 409) return assertAccepted(inserted.status);
  } else {
    assertAccepted(existing.status);
  }
  assertAccepted((await googleWalletRequest(update, path, body)).status);
}

/** Solo se memoiza una clase asegurada con éxito. */
async function ensureGoogleClass(classId: string): Promise<void> {
  if (classMemo?.id === classId) {
    return classMemo.ready;
  }
  const ready = upsertRemote("genericClass", classId, buildGoogleClass(classId), "PATCH");
  classMemo = { id: classId, ready };
  try {
    await ready;
  } catch (error) {
    if (classMemo?.ready === ready) classMemo = undefined;
    throw error;
  }
}

async function lockGoogle(tx: Tx, personId: string): Promise<void> {
  await shortAdvisoryLock(tx, `wallet-google:${personId}`);
}

type GooglePass = typeof walletPass.$inferSelect;

async function findGooglePass(tx: Tx, personId: string): Promise<GooglePass | undefined> {
  const [pass] = await tx
    .select()
    .from(walletPass)
    .where(and(eq(walletPass.personId, personId), eq(walletPass.platform, "GOOGLE")));
  return pass;
}

const objectPath = (id: string) => remotePath("genericObject", id);

async function markRevoked(tx: Tx, pass: GooglePass): Promise<void> {
  await tx.update(walletPass).set({ revokedAt: new Date() }).where(eq(walletPass.id, pass.id));
}

/** Un pase que Google ya no tiene (404) también queda vencido de este lado. */
async function expirePass(tx: Tx, pass: GooglePass): Promise<void> {
  const { status } = await googleWalletRequest("PATCH", objectPath(pass.externalId), {
    state: "EXPIRED",
  });
  if (status !== 404) assertAccepted(status);
  await markRevoked(tx, pass);
}

async function erasePass(tx: Tx, pass: GooglePass, classId: string): Promise<void> {
  const { status } = await googleWalletRequest(
    "PUT",
    objectPath(pass.externalId),
    buildGoogleTombstone(pass.externalId, classId),
  );
  if (status !== 404) assertAccepted(status);
  await tx.delete(walletPass).where(eq(walletPass.id, pass.id));
}

type StatusRule = (status: MembershipStatus) => boolean;

/** Refrescar conserva el pase en ON_LEAVE, aunque emitir no lo admita ni el anfitrión su check-in. */
const keepsPass: StatusRule = (status) => status !== "INACTIVE";

/** Si lo que se mandó a Google sigue siendo lo que dice la base. */
async function isCurrentSnapshot(
  tx: Tx,
  data: CarnetData,
  statusAllowed: StatusRule,
): Promise<boolean> {
  const member = await getWalletMemberState(tx, data.personId);
  const credential = await getCarnetCredential(data.personId, tx);
  return Boolean(
    member &&
      !member.anonymizedAt &&
      statusAllowed(member.status) &&
      member.walletEpoch === data.walletEpoch &&
      credential?.walletEpoch === data.walletEpoch &&
      credential.revision === data.revision,
  );
}

async function resyncIfChanged(
  tx: Tx,
  data: CarnetData,
  statusAllowed: StatusRule,
): Promise<boolean> {
  const current = await isCurrentSnapshot(tx, data, statusAllowed);
  if (!current) {
    await enqueueEvent(tx, eventOf(walletSync, { personId: data.personId }));
  }
  return current;
}

/** La reserva se confirma antes del primer REST, incluso antes de asegurar la clase. */
export async function issueGoogleSaveUrl(personId: string): Promise<string> {
  const config = googleConfig();
  const ids = googleIdentifiers(config.issuerId, config.classSuffix, personId);
  await getDb().transaction(async (tx) => {
    const credential = await getOrCreateCarnetCredential(tx, personId);
    await tx
      .insert(walletPass)
      .values({
        personId,
        platform: "GOOGLE",
        externalId: ids.id,
        walletEpoch: credential.walletEpoch,
        tokenRevision: credential.revision,
      })
      .onConflictDoNothing({ target: [walletPass.personId, walletPass.platform] });
  });
  const url = await getDb().transaction(async (tx) => {
    await lockGoogle(tx, personId);
    const data = await loadCarnetData(personId, tx);
    if (!(await isCurrentSnapshot(tx, data, canParticipate))) return null;
    const pass = await findGooglePass(tx, personId);
    if (!pass || pass.externalId !== ids.id) {
      // Cambiar emisor/sufijo con pases existentes requiere conservar y migrar los IDs anteriores.
      throw issueError(
        "PASS_MISMATCH",
        "La configuración de Google Wallet no coincide con el pase registrado",
      );
    }
    await ensureGoogleClass(ids.classId);
    const object = buildGoogleObject(data, { ...ids, appUrl: config.appUrl });
    await upsertRemote("genericObject", ids.id, object, "PUT");
    await recordPassIssued(tx, "GOOGLE", ids.id, data);
    if (!(await resyncIfChanged(tx, data, canParticipate))) return null;
    const jwt = signSaveJwt(buildSaveClaims({ ...ids, ...config }));
    const saveUrl = `https://pay.google.com/gp/v/save/${jwt}`;
    if (saveUrl.length > 1800)
      throw issueError("LINK_TOO_LONG", "El enlace de Google Wallet supera el tamaño admitido");
    return saveUrl;
  });
  if (!url) {
    throw issueError(
      "CHANGED_DURING_ISSUE",
      "El carnet cambió durante la emisión; volvé a intentarlo",
    );
  }
  return url;
}

/** Serializa el REST; las rotaciones y bajas usan otro lock y no esperan a la red. */
export async function refreshGooglePass(personId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await lockGoogle(tx, personId);
    const pass = await findGooglePass(tx, personId);
    if (!pass) return;
    const member = await getWalletMemberState(tx, personId);
    const anonymous = !member || member.anonymizedAt !== null;
    if (!anonymous && pass.revokedAt) return;
    if (!isGoogleWalletConfigured()) {
      throw new WalletError(
        "NOT_CONFIGURED",
        "Sin credenciales para sincronizar un pase Google existente",
      );
    }
    const classId = pass.externalId.slice(0, pass.externalId.lastIndexOf("."));
    if (anonymous) return erasePass(tx, pass, classId);
    if (member.status === "INACTIVE" || pass.walletEpoch !== member.walletEpoch) {
      return expirePass(tx, pass);
    }
    const credential = await getCarnetCredential(personId, tx);
    if (credential?.walletEpoch !== member.walletEpoch) return expirePass(tx, pass);
    const data = await loadCarnetData(personId, tx);
    const result = await googleWalletRequest(
      "PUT",
      objectPath(pass.externalId),
      buildGoogleObject(data, {
        id: pass.externalId,
        classId,
        appUrl: getEnv().APP_URL,
      }),
    );
    if (result.status === 404) return markRevoked(tx, pass);
    assertAccepted(result.status);
    const now = new Date();
    await tx
      .update(walletPass)
      .set({
        walletEpoch: data.walletEpoch,
        tokenRevision: data.revision,
        renderedTermId: data.term?.id ?? null,
        lastRefreshedAt: now,
        // Una reserva se confirma al comprobar que el objeto remoto existe; no se recrea si falta.
        ...(pass.issuedAt ? {} : { issuedAt: now, lastIssuedAt: now }),
      })
      .where(eq(walletPass.id, pass.id));
    await resyncIfChanged(tx, data, keepsPass);
  });
}

/** Olvida la clase que ya se creó y pone el transporte dado, o el de verdad si no llega ninguno. */
export function resetGoogleWalletForTests(transport?: GoogleTransport): void {
  classMemo = undefined;
  setGoogleWalletTransportForTests(transport);
}
