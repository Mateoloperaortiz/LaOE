import { describe, expect, it, vi } from "vitest";
import { actorContext, sessionActorContext } from "@/app/_lib/actor";
import { IP } from "../helpers/admin-session";

vi.mock("next/headers", () => import("../helpers/admin-session"));

const session = {
  personId: "persona-sintetica",
  email: "sintetica@example.test",
  isAdmin: true,
  permissions: [{ code: "ADMIN", committeeId: null }],
};

describe("actor de un comando", () => {
  it("actorContext entrega solo quién y desde dónde: nada más de la sesión pasa al dominio", async () => {
    expect(await actorContext(session)).toEqual({
      personId: "persona-sintetica",
      ip: IP,
    });
  });

  it("sessionActorContext conserva la sesión para los comandos que autorizan con ella", async () => {
    expect(await sessionActorContext(session)).toEqual({ ...session, ip: IP });
  });
});
