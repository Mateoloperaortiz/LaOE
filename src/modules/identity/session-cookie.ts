import "server-only";
import { getEnv } from "@/env";
import { SESSION_COOKIE } from "./cookie";
import { signOut } from "./domain/session";

// Único sitio que escribe y borra la cookie de sesión (ADR-127). No es `"use server"` a propósito:
// ahí toda función exportada queda como server action. El nombre vive en `cookie.ts`, sin
// dependencias de Node, porque también lo lee el proxy.

/**
 * `next/headers` se importa acá adentro: el `index.ts` del módulo reexporta este archivo y también
 * lo carga Node sin Next (el cargador de Playwright), donde ese import no resuelve (ADR-128).
 */
async function cookieStore() {
  const { cookies } = await import("next/headers");
  return cookies();
}

interface SessionCookieInput {
  /** El token en claro que devolvió el dominio al abrir la sesión; en la base solo queda su hash. */
  token: string;
  /** El vencimiento de la sesión en la base. */
  expiresAt: Date;
  /**
   * Con `true` la cookie lleva el vencimiento de la sesión; con `false` va sin él y dura lo que el
   * navegador abierto. No tiene valor por defecto: cada camino dice cuál es el suyo.
   */
  remember: boolean;
}

/**
 * Escribe la cookie de la sesión recién abierta, sin `domain`: es solo del host que la escribe
 * (ADR-085). `secure` sale del esquema de `APP_URL`: en local se sirve por http.
 */
export async function writeSessionCookie(input: SessionCookieInput): Promise<void> {
  const store = await cookieStore();
  store.set({
    name: SESSION_COOKIE,
    value: input.token,
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().APP_URL.startsWith("https://"),
    path: "/",
    ...(input.remember ? { expires: input.expiresAt } : {}),
  });
}

/** Revoca la sesión que trae este dispositivo y borra su cookie, también cuando ya venció. */
export async function closeCurrentSession(device: {
  pushEndpoint: string | null;
  ip: string | null;
}): Promise<void> {
  const store = await cookieStore();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await signOut(token, device);
  }
  store.delete(SESSION_COOKIE);
}
