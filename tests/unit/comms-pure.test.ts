import { describe, expect, it } from "vitest";
import { NOTIFICATION_MAX_RECIPIENTS, notificationRequestedSchema } from "@/domain-events/comms";
import {
  ADDRESS_MARK,
  DEFAULT_PREFERENCES,
  notificationExpired,
  shouldDeliver,
  withoutAddresses,
} from "@/modules/comms/domain/delivery-pure";
import {
  campaignEligibility,
  markdownToMailHtml,
  markdownToPlain,
  renderTemplate,
  sendEligibility,
} from "@/modules/comms/domain/templates-pure";
import { splitTitleBody } from "@/shared/copy/render";

describe("withoutAddresses (ADR-114 regla 5)", () => {
  it("quita toda dirección de correo de un texto ajeno y deja lo demás", () => {
    expect(
      withoutAddresses("Resend: validation_error: no se entrega a ana.r7k2@eafit.edu.co"),
    ).toBe(`Resend: validation_error: no se entrega a ${ADDRESS_MARK}`);
    expect(withoutAddresses("proveedor caído")).toBe("proveedor caído");
    expect(withoutAddresses("")).toBe("");
  });

  it.each([
    "Ana.R7K2@Eafit.Edu.Co",
    "<ana.r7k2@eafit.edu.co>",
    '"ana.r7k2@eafit.edu.co",',
    "to=ana.r7k2%40eafit.edu.co",
    "(ana.r7k2+oe@eafit.edu.co);otra.p4m9@correo.example",
    "ana.r7k2@",
    "@eafit.edu.co",
  ])("no deja ni media dirección cuando viene escrita como %s", (written) => {
    const clean = withoutAddresses(`Rechazada: ${written} no está verificada`);
    expect(clean).toBe(`Rechazada: ${ADDRESS_MARK} no está verificada`);
    expect(clean.toLowerCase()).not.toContain("ana.r7k2");
    expect(clean).not.toContain("eafit");
  });

  it("quita cada dirección de un texto que trae varias", () => {
    expect(withoutAddresses("a.b1c2@uno.example y d.e3f4@dos.example fallaron")).toBe(
      `${ADDRESS_MARK} y ${ADDRESS_MARK} fallaron`,
    );
  });
});

describe("shouldDeliver (ADR-038 regla 2)", () => {
  it("cada tipo de push obedece a su preferencia y lo transaccional llega siempre", () => {
    const off = {
      emailCampaigns: false,
      pushAnnouncements: false,
      pushPoints: false,
      pushReminders: false,
      pushWordle: false,
      pushGamerStreak: false,
    };
    expect(shouldDeliver("ANNOUNCEMENT", DEFAULT_PREFERENCES)).toBe(true);
    expect(shouldDeliver("ANNOUNCEMENT", off)).toBe(false);
    expect(shouldDeliver("POINTS", { ...off, pushPoints: true })).toBe(true);
    expect(shouldDeliver("POINTS", off)).toBe(false);
    expect(shouldDeliver("REMINDER", { ...off, pushReminders: true })).toBe(true);
    expect(shouldDeliver("SURVEY", off)).toBe(false);
    expect(shouldDeliver("SURVEY", { ...off, pushReminders: true })).toBe(true);
    expect(shouldDeliver("TRANSACTIONAL", off)).toBe(true);
    // El Wordle tiene interruptor propio: ni los puntos ni los recordatorios lo encienden (ADR-074).
    expect(shouldDeliver("WORDLE", DEFAULT_PREFERENCES)).toBe(true);
    expect(shouldDeliver("WORDLE", off)).toBe(false);
    expect(shouldDeliver("WORDLE", { ...off, pushPoints: true, pushReminders: true })).toBe(false);
    expect(shouldDeliver("WORDLE", { ...off, pushWordle: true })).toBe(true);
    // El aviso de racha gamer empieza apagado y no hereda los otros interruptores (ADR-131).
    expect(shouldDeliver("GAMER_STREAK", DEFAULT_PREFERENCES)).toBe(false);
    expect(shouldDeliver("GAMER_STREAK", { ...off, pushWordle: true })).toBe(false);
    expect(shouldDeliver("GAMER_STREAK", { ...off, pushGamerStreak: true })).toBe(true);
  });
  it("la preferencia de campañas por correo no gobierna ningún push", () => {
    const onlyMail = { ...DEFAULT_PREFERENCES, emailCampaigns: false };
    expect(shouldDeliver("ANNOUNCEMENT", onlyMail)).toBe(true);
    expect(shouldDeliver("REMINDER", onlyMail)).toBe(true);
  });
});

describe("notificationRequestedSchema", () => {
  it("acepta destinatarios con URL propia y rechaza listas vacías o demasiado largas", () => {
    const ok = notificationRequestedSchema.parse({
      kind: "SURVEY",
      recipients: [{ personId: "a" }, { personId: "b", url: "/app/encuesta/x" }],
      title: "¿Cómo estuvo?",
      url: "/app",
      dedupeKey: "survey:1",
    });
    expect(ok.body).toBe("");
    expect(ok.recipients[1]?.url).toBe("/app/encuesta/x");
    const valid = {
      kind: "SURVEY",
      recipients: [{ personId: "a" }],
      title: "x",
      url: "/app",
      dedupeKey: "k",
    };
    expect(() => notificationRequestedSchema.parse({ ...valid, recipients: [] })).toThrow();
    const many = Array.from({ length: NOTIFICATION_MAX_RECIPIENTS + 1 }, (_, i) => ({
      personId: `p${i}`,
    }));
    expect(() =>
      notificationRequestedSchema.parse({ ...valid, kind: "REMINDER", recipients: many }),
    ).toThrow();
    expect(() => notificationRequestedSchema.parse({ ...valid, kind: "OTRO" })).toThrow();
  });
});

describe("splitTitleBody", () => {
  it("separa título y cuerpo por el primer ' · ' y conserva los demás", () => {
    expect(splitTitleBody("Hoy: Integración · 18:00 en el Bloque 29 · abre a las 17:30")).toEqual({
      title: "Hoy: Integración",
      body: "18:00 en el Bloque 29 · abre a las 17:30",
    });
    expect(splitTitleBody("Solo título")).toEqual({ title: "Solo título", body: "" });
  });
});

describe("plantillas de correo (ADR-038 regla 8)", () => {
  const values = {
    nombre: "Ana",
    apellido: "Pérez",
    correo: "ana@eafit.edu.co",
    comités: "Pixel, A3",
    semestre: "2026-2",
    url: "https://oeeafit.com",
  };

  it("sustituye las variables conocidas y deja las demás tal cual", () => {
    expect(renderTemplate("Hola {nombre} {apellido}, sos de {comités} en {semestre}", values)).toBe(
      "Hola Ana Pérez, sos de Pixel, A3 en 2026-2",
    );
    expect(renderTemplate("{desconocida} y {url}", values)).toBe(
      "{desconocida} y https://oeeafit.com",
    );
  });

  it("convierte el subconjunto Markdown a HTML con estilos y escapa el HTML crudo", () => {
    const html = markdownToMailHtml(
      "# Título\n\nHola **vos** con *énfasis* y [Mi OE](https://oeeafit.com/app).\n\n- uno\n- dos\n\n1. primero\n2. segundo\n\n<script>alert(1)</script>",
    );
    expect(html).toContain("<h1");
    expect(html).toContain("Título</h1>");
    expect(html).toContain("<strong>vos</strong>");
    expect(html).toContain("<em>énfasis</em>");
    expect(html).toContain(
      '<a href="https://oeeafit.com/app" style="color:#001f3e;text-decoration:underline">Mi OE</a>',
    );
    expect(html).toContain("<ul");
    expect(html).toContain('<li style="margin:4px 0">dos</li>');
    expect(html).toContain("<ol");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(markdownToMailHtml("[x](javascript:alert(1))")).not.toContain("<a ");
  });

  it("el texto plano quita las marcas y deja los enlaces como texto (url)", () => {
    expect(markdownToPlain("## Hola\n\nMirá **esto** y [acá](https://x.co).\n\n- a\n- b")).toBe(
      "HOLA\n\nMirá esto y acá (https://x.co).\n\n- a\n- b",
    );
  });

  it("la elegibilidad sigue la decisión 2: roster por defecto, resto con consentimiento", () => {
    const base = {
      email: "a@eafit.edu.co",
      personalEmail: null,
      membershipStatus: "ACTIVE",
      emailCampaigns: true,
      hasCommunicationsConsent: false,
    };
    expect(campaignEligibility(base)).toEqual({ ok: true, address: "a@eafit.edu.co" });
    expect(campaignEligibility({ ...base, membershipStatus: "ON_LEAVE" }).ok).toBe(true);
    expect(campaignEligibility({ ...base, emailCampaigns: false })).toEqual({
      ok: false,
      reason: "OPTED_OUT",
    });
    expect(campaignEligibility({ ...base, membershipStatus: "INACTIVE" })).toEqual({
      ok: false,
      reason: "NO_CONSENT",
    });
    expect(
      campaignEligibility({
        ...base,
        membershipStatus: "INACTIVE",
        hasCommunicationsConsent: true,
        personalEmail: "ana@gmail.com",
      }),
    ).toEqual({ ok: true, address: "ana@gmail.com" });
    expect(campaignEligibility({ ...base, membershipStatus: null, email: "" })).toEqual({
      ok: false,
      reason: "NO_EMAIL",
    });
  });
});

describe("elegibilidad al enviar (ADR-115 regla 7)", () => {
  const member = {
    anonymized: false,
    email: "a@eafit.edu.co",
    personalEmail: "a@example.com",
    membershipStatus: "ACTIVE",
    hasCommunicationsConsent: false,
  };

  it("quien sigue en el roster recibe en su correo institucional, con o sin consentimiento", () => {
    expect(sendEligibility(member)).toEqual({ ok: true, address: "a@eafit.edu.co" });
    expect(sendEligibility({ ...member, membershipStatus: "ON_LEAVE" }).ok).toBe(true);
  });

  it("quien se anonimizó no recibe, tenga los datos que tenga", () => {
    expect(sendEligibility({ ...member, anonymized: true })).toEqual({
      ok: false,
      reason: "ANONYMIZED",
    });
    expect(
      sendEligibility({ ...member, anonymized: true, hasCommunicationsConsent: true }),
    ).toEqual({ ok: false, reason: "ANONYMIZED" });
  });

  it("quien salió del roster solo recibe con consentimiento vivo, y en su correo personal si lo tiene", () => {
    const left = { ...member, membershipStatus: "INACTIVE" };
    expect(sendEligibility(left)).toEqual({ ok: false, reason: "NO_CONSENT" });
    expect(sendEligibility({ ...left, hasCommunicationsConsent: true })).toEqual({
      ok: true,
      address: "a@example.com",
    });
    expect(
      sendEligibility({ ...left, hasCommunicationsConsent: true, personalEmail: null }),
    ).toEqual({ ok: true, address: "a@eafit.edu.co" });
    expect(sendEligibility({ ...left, membershipStatus: null })).toEqual({
      ok: false,
      reason: "NO_CONSENT",
    });
  });

  it("a quien sigue en el roster sin correo institucional no se le escribe al personal", () => {
    expect(sendEligibility({ ...member, email: null })).toEqual({ ok: false, reason: "NO_EMAIL" });
  });

  it("sin ninguno de los dos correos no hay a dónde escribirle, aunque haya consentimiento", () => {
    const left = { ...member, membershipStatus: "INACTIVE", hasCommunicationsConsent: true };
    expect(sendEligibility({ ...left, email: null, personalEmail: null })).toEqual({
      ok: false,
      reason: "NO_EMAIL",
    });
  });
});

describe("notificationExpired (ADR-122 regla 9)", () => {
  const now = new Date("2026-09-14T23:00:00.000Z");

  it("un aviso sin vencimiento no vence nunca", () => {
    expect(notificationExpired(undefined, now)).toBe(false);
  });

  it("vence desde su instante, incluido: un milisegundo antes todavía no", () => {
    expect(notificationExpired("2026-09-14T23:00:00.001Z", now)).toBe(false);
    expect(notificationExpired("2026-09-14T23:00:00.000Z", now)).toBe(true);
    expect(notificationExpired("2026-09-14T22:59:59.999Z", now)).toBe(true);
  });

  it("un vencimiento que no se lee como instante cuenta como vencido: no se entrega", () => {
    expect(notificationExpired("mañana a las seis", now)).toBe(true);
    expect(notificationExpired("", now)).toBe(true);
  });

  it("con un reloj que no da la hora, un aviso con vencimiento tampoco se entrega", () => {
    expect(notificationExpired("2026-09-14T23:00:00.001Z", new Date(Number.NaN))).toBe(true);
  });
});
