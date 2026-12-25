import { createHash, createHmac, scrypt, scryptSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  burnPasswordTime,
  checkPassword,
  codeMatches,
  decoyCodeHash,
  describeUserAgent,
  emailLogDigest,
  generateCode,
  generateToken,
  hashCode,
  hashPassword,
  hashToken,
  normalizeEmail,
  otpAttemptBudget,
  personAttemptKey,
  safeNextPath,
  verifyPassword,
} from "@/modules/identity/domain/pure";

vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  return { ...crypto, scrypt: vi.fn(crypto.scrypt) };
});

describe("safeNextPath", () => {
  it("acepta rutas del mismo origen con query", () => {
    expect(safeNextPath("/app/ajustes?x=1")).toBe("/app/ajustes?x=1");
  });
  it("rechaza orígenes externos, esquemas y trucos de barras", () => {
    for (const bad of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      "",
      42,
      null,
      "/app\n",
    ]) {
      expect(safeNextPath(bad)).toBe("/app");
    }
  });
  it("excluye /ingresar y /api", () => {
    expect(safeNextPath("/ingresar")).toBe("/app");
    expect(safeNextPath("/ingresar/x?next=/app")).toBe("/app");
    expect(safeNextPath("/api/health")).toBe("/app");
    expect(safeNextPath("/apisonadora")).toBe("/apisonadora");
  });
  it("usa el fallback pedido", () => {
    expect(safeNextPath(undefined, "/admin")).toBe("/admin");
  });
});

describe("códigos y hashes", () => {
  it("genera seis dígitos o respeta el fijo", () => {
    expect(generateCode()).toMatch(/^\d{6}$/);
    expect(generateCode("123456")).toBe("123456");
  });
  it("el hash depende del secreto, el correo y el código", () => {
    const hash = hashCode("s", "a@eafit.edu.co", "111111");
    expect(hash).toBe(hashCode("s", "a@eafit.edu.co", "111111"));
    expect(hash).not.toBe(hashCode("t", "a@eafit.edu.co", "111111"));
    expect(hash).not.toBe(hashCode("s", "b@eafit.edu.co", "111111"));
    expect(codeMatches(hash, "s", "a@eafit.edu.co", "111111")).toBe(true);
    expect(codeMatches(hash, "s", "a@eafit.edu.co", "111112")).toBe(false);
  });
  it("el hash señuelo tiene la forma de un SHA-256, cambia cada vez y ningún código lo cumple", () => {
    const decoy = decoyCodeHash();
    expect(decoy).toMatch(/^[0-9a-f]{64}$/);
    expect(decoyCodeHash()).not.toBe(decoy);
    expect(codeMatches(decoy, "s", "a@eafit.edu.co", "123456")).toBe(false);
  });
  it("el hash del token coincide con SHA-256 y cambia con el token", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashToken("abd")).not.toBe(hashToken("abc"));
  });
});

describe("tope acumulado del código (ADR-113)", () => {
  it("lejos del tope un código nuevo trae sus cinco intentos", () => {
    expect(otpAttemptBudget(0)).toBe(5);
    expect(otpAttemptBudget(10)).toBe(5);
  });
  it("cerca del tope trae solo los que le quedan al correo, y con quince fallos ninguno", () => {
    expect(otpAttemptBudget(11)).toBe(4);
    expect(otpAttemptBudget(14)).toBe(1);
    expect(otpAttemptBudget(15)).toBe(0);
    expect(otpAttemptBudget(40)).toBe(0);
  });
  it("una cuenta que no es un número no da intentos", () => {
    expect(otpAttemptBudget(Number.NaN)).toBe(0);
    expect(otpAttemptBudget(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("correo y dispositivo", () => {
  it("normaliza el correo", () => {
    expect(normalizeEmail("  Sintetica@EAFIT.edu.co ")).toBe("sintetica@eafit.edu.co");
  });
  it("describe el agente de usuario sin librerías", () => {
    expect(
      describeUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ browser: "Safari", os: "iPhone" });
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/128.0 Safari/537.36",
      ),
    ).toEqual({ browser: "Chrome", os: "Mac" });
    expect(describeUserAgent(null)).toEqual({ browser: null, os: null });
  });
});

describe("contraseña propia (ADR-051)", () => {
  it("guarda los parámetros en el hash y verifica contra ellos", async () => {
    const hash = await hashPassword("una frase larga y propia");
    expect(hash.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(hash.split("$")).toHaveLength(6);
    expect(await verifyPassword(hash, "una frase larga y propia")).toBe(true);
    expect(await verifyPassword(hash, "una frase larga y ajena")).toBe(false);
  });

  it("usa una sal distinta en cada hash", async () => {
    const [one, other] = await Promise.all([
      hashPassword("misma clave"),
      hashPassword("misma clave"),
    ]);
    expect(one).not.toBe(other);
  });

  it("sigue verificando un hash con parámetros viejos", async () => {
    // Sube el costo sin migración: lo que decide es lo que está guardado, no lo que rige hoy.
    const salt = Buffer.from("sal-de-prueba-16");
    const derived = scryptSync("clave de antes", salt, 32, { N: 1024, r: 8, p: 1 });
    const old = `scrypt$1024$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
    expect(await verifyPassword(old, "clave de antes")).toBe(true);
    expect(await verifyPassword(old, "otra cosa")).toBe(false);
  });

  it("rechaza un hash mal formado sin reventar", async () => {
    for (const broken of [
      "",
      "scrypt$32768$8$1$solo-cinco",
      "argon2$1$2$3$a$b",
      "scrypt$x$8$1$a$b",
    ]) {
      expect(await verifyPassword(broken, "lo que sea")).toBe(false);
    }
  });

  it("espera una derivación con el costo de una contraseña cuando no hay credencial", async () => {
    let complete: (() => void) | undefined;
    vi.mocked(scrypt).mockClear();
    vi.mocked(scrypt).mockImplementationOnce((...args: Parameters<typeof scrypt>) => {
      complete = () => args[4](null, Buffer.alloc(32));
    });
    let settled = false;
    const pending = burnPasswordTime().then(() => {
      settled = true;
    });
    expect(scrypt).toHaveBeenCalledExactlyOnceWith(
      "",
      expect.any(Buffer),
      32,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      expect.any(Function),
    );
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(complete).toBeTypeOf("function");
    complete?.();
    await pending;
    expect(settled).toBe(true);
  });
});

describe("checkPassword", () => {
  const context = {
    email: "camila.inventada@eafit.edu.co",
    names: ["Camila", "Inventada Prueba"],
  };

  it("acepta una contraseña larga que no es de nadie", () => {
    expect(checkPassword("caracol de tinta 91", context)).toBeNull();
  });

  it("exige el mínimo de diez caracteres", () => {
    expect(checkPassword("nueve car", context)).toBe("SHORT");
    expect(checkPassword("diez chars", context)).toBeNull();
  });

  it("rechaza las comunes y las de un solo carácter repetido", () => {
    expect(checkPassword("qwertyuiop", context)).toBe("COMMON");
    expect(checkPassword("Contraseña123", context)).toBe("COMMON");
    expect(checkPassword("aaaaaaaaaaaa", context)).toBe("COMMON");
  });

  it("rechaza lo que lleva el correo o el nombre, con o sin tildes", () => {
    expect(checkPassword("camila es la mejor", context)).toBe("PERSONAL");
    expect(checkPassword("xx inventada xx 2026", context)).toBe("PERSONAL");
    expect(checkPassword("nada de INVENTADA acá", context)).toBe("PERSONAL");
    expect(checkPassword("un rato con Cámílá", context)).toBe("PERSONAL");
  });

  it("no se confunde con fragmentos de menos de cuatro letras", () => {
    expect(
      checkPassword("bulevar de tinta", { email: "ana@eafit.edu.co", names: ["Ana"] }),
    ).toBeNull();
  });
});

describe("generateToken", () => {
  it("da tokens opacos distintos y sin caracteres de URL", () => {
    const one = generateToken();
    expect(one).not.toBe(generateToken());
    expect(one).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe("personAttemptKey", () => {
  it("da una clave por persona que ningún correo normalizado iguala", () => {
    const key = personAttemptKey("p4k2n9x0q1w3e5r7t8y6u1i0");

    expect(key).not.toBe(personAttemptKey("otra"));
    // Lo que el ingreso sin sesión escribe y cuenta pasa siempre por `normalizeEmail`.
    for (const written of [key, ` ${key} `, key.toUpperCase(), key.toLowerCase()]) {
      expect(normalizeEmail(written)).not.toBe(key);
    }
  });
});

describe("emailLogDigest (ADR-114, regla 5)", () => {
  const SERVER_SECRET = "clave-sintetica-de-prueba-0123456789abcdef";
  const EMAIL = "ana.prueba@eafit.edu.co";

  it("da el mismo resumen para el mismo correo, se escriba como se escriba", () => {
    const digest = emailLogDigest(SERVER_SECRET, EMAIL);

    for (const written of [EMAIL, "Ana.Prueba@EAFIT.edu.co", `  ${EMAIL}\n`, EMAIL.toUpperCase()]) {
      expect(emailLogDigest(SERVER_SECRET, written)).toBe(digest);
    }
  });

  it("es corto, en hexadecimal, y no deja ver ninguna parte del correo", () => {
    const digest = emailLogDigest(SERVER_SECRET, EMAIL);

    expect(digest).toMatch(/^[0-9a-f]{16}$/);
    for (const part of ["ana", "prueba", "eafit", "@"]) {
      expect(digest).not.toContain(part);
    }
  });

  it("distingue correos: dos distintos no comparten resumen", () => {
    const digests = new Set(
      [EMAIL, "ana.prueba@eafit.edu.com", "ana.pruebas@eafit.edu.co", "ana@eafit.edu.co", ""].map(
        (mail) => emailLogDigest(SERVER_SECRET, mail),
      ),
    );

    expect(digests.size).toBe(5);
  });

  it("depende de la clave del servidor: sin ella una lista de correos no lo reproduce", () => {
    const digest = emailLogDigest(SERVER_SECRET, EMAIL);
    const digestLength = digest.length;

    expect(emailLogDigest(`${SERVER_SECRET}x`, EMAIL)).not.toBe(digest);
    // Lo que alguien con el roster a mano podría calcular por su cuenta: hashes sin clave.
    for (const algorithm of ["sha256", "sha1", "md5"]) {
      expect(createHash(algorithm).update(EMAIL).digest("hex").slice(0, digestLength)).not.toBe(
        digest,
      );
    }
  });

  it("lleva un separador propio: no es la firma que la misma clave da en otro uso", () => {
    const digest = emailLogDigest(SERVER_SECRET, EMAIL);
    const digestLength = digest.length;

    // La clave sola firma el carnet; con ella sobre el correo saldría un valor de otro dominio.
    expect(
      createHmac("sha256", SERVER_SECRET).update(EMAIL).digest("hex").slice(0, digestLength),
    ).not.toBe(digest);
    expect(hashCode(SERVER_SECRET, EMAIL, "").slice(0, digestLength)).not.toBe(digest);
  });

  it("no cambia de una versión a otra: los registros viejos se siguen correlacionando", () => {
    expect(emailLogDigest(SERVER_SECRET, EMAIL)).toBe("97ea576e28f9905a");
  });

  it("sin clave no hay resumen: se niega antes que dar un hash que se pueda invertir", () => {
    expect(() => emailLogDigest("", EMAIL)).toThrow("falta la clave del servidor");
  });
});
