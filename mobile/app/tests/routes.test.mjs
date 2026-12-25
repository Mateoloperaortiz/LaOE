import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceRoute,
  casaOrigin,
  isLocalRoute,
  notificationRoute,
  signedStorageUrl,
  verifiedDestination,
} from "../src/routes.ts";

const origin = "https://oeeafit.com";

test("un QR de asistencia conserva el código y la ocasión de la misma casa", () => {
  for (const url of ["/a/abcd123456?c=123456", `${origin}/a/abcd123456/?c=123456`]) {
    assert.equal(attendanceRoute(url, origin), "/a/abcd123456?c=123456");
  }
  for (const url of [
    "https://otra.invalid/a/abcd123456",
    "/app/ajustes",
    "/a/abcd123456?c=12345",
    "/a/abcd123456#sesion",
  ]) {
    assert.equal(attendanceRoute(url, origin), null);
  }
});

test("las rutas internas conservan la búsqueda y se resuelven dentro de la casa", () => {
  assert.ok(isLocalRoute("/app/agenda?mes=2026-11"));
  assert.ok(isLocalRoute("/f/mi-formulario"));
  for (const value of [
    "//otra.invalid",
    "/app/../admin",
    "/app#qr",
    "https://otra.invalid",
    "/\\otro",
    null,
  ]) {
    assert.equal(isLocalRoute(value), false);
  }
});

test("el origen de producción usa TLS y el emulador admite desarrollo local", () => {
  assert.equal(casaOrigin(), origin);
  assert.equal(casaOrigin("http://10.0.2.2:3171"), "http://10.0.2.2:3171");
  assert.throws(() => casaOrigin("http://oeeafit.com"));
  assert.throws(() => casaOrigin(`${origin}/otra-casa`));
});

test("los enlaces HTTPS abren la activación, la pantalla o el QR del propio dominio", () => {
  const grant = "a".repeat(43);
  assert.deepEqual(verifiedDestination(`${origin}/activar/${grant}`, origin), {
    kind: "activation",
    value: grant,
  });
  assert.deepEqual(verifiedDestination(`${origin}/app/agenda?mes=2026-11`, origin), {
    kind: "screen",
    value: "/app/agenda?mes=2026-11",
  });
  assert.deepEqual(verifiedDestination("mioe://a/abcd123456", origin), {
    kind: "screen",
    value: "/a/abcd123456",
  });
  for (const url of [
    `mioe://activar/${grant}`,
    `https://otra.invalid/activar/${grant}`,
    `https://usuario@oeeafit.com/activar/${grant}`,
    `${origin}/activar/${grant}?destino=otro`,
    `${origin}/activar/${grant}#otro`,
    `${origin}/activar/abc`,
    `http://oeeafit.com/activar/${grant}`,
  ])
    assert.equal(verifiedDestination(url, origin), null);
});

test("el almacenamiento firmado conserva la firma y acepta HTTP únicamente entre servicios locales", () => {
  const localAsset = "http://127.0.0.1:3900/media/foto?firma=123";
  assert.equal(signedStorageUrl(localAsset, "http://10.0.2.2:3171"), localAsset);
  assert.equal(signedStorageUrl(localAsset, origin), null);
  assert.equal(signedStorageUrl("http://almacen.invalid/foto", "http://localhost:3000"), null);
  assert.equal(signedStorageUrl("https://sesion@almacen.invalid/foto", origin), null);
  const asset = "https://almacen.invalid/foto?firma=123";
  assert.equal(signedStorageUrl(asset, origin), asset);
});

test("cámara, activación y avisos aceptan los alias de simulador exclusivamente en el mismo puerto HTTP", () => {
  const grant = "c".repeat(43);
  for (const api of ["http://localhost:3171", "http://127.0.0.1:3171", "http://10.0.2.2:3171"]) {
    for (const host of ["localhost", "127.0.0.1", "10.0.2.2"]) {
      const base = `http://${host}:3171`;
      assert.equal(attendanceRoute(`${base}/a/abcd123456?c=123456`, api), "/a/abcd123456?c=123456");
      assert.deepEqual(verifiedDestination(`${base}/activar/${grant}`, api), {
        kind: "activation",
        value: grant,
      });
      assert.equal(
        notificationRoute(`${base}/app/agenda?mes=2026-11`, api),
        "/app/agenda?mes=2026-11",
      );
    }
    for (const foreign of [
      "http://localhost:3172",
      "http://otro.local:3171",
      "https://localhost:3171",
      "http://usuario@127.0.0.1:3171",
    ]) {
      assert.equal(attendanceRoute(`${foreign}/a/abcd123456`, api), null);
      assert.equal(verifiedDestination(`${foreign}/activar/${grant}`, api), null);
      assert.equal(notificationRoute(`${foreign}/app/agenda`, api), null);
    }
  }
  for (const other of [
    "https://127.0.0.1:3171",
    "https://localhost:3172",
    "http://localhost:3171",
    "https://nombre@localhost:3171",
  ]) {
    assert.equal(attendanceRoute(`${other}/a/abcd123456`, "https://localhost:3171"), null);
    assert.equal(verifiedDestination(`${other}/activar/${grant}`, "https://localhost:3171"), null);
    assert.equal(notificationRoute(`${other}/admin/campo`, "https://localhost:3171"), null);
  }
  assert.equal(notificationRoute("/admin/campo", origin), "/admin/campo");
  assert.equal(notificationRoute("https://oeeafit.com/app/agenda", origin), "/app/agenda");
  assert.equal(notificationRoute(`https://oeeafit.com/activar/${grant}`, origin), null);
});

test("los widgets solo abren la lista o la ficha local de un partido", () => {
  assert.deepEqual(verifiedDestination("mioe://deportes", origin), {
    kind: "screen",
    value: "/app/deportes",
  });
  assert.deepEqual(verifiedDestination("mioe://deportes/abc123", origin), {
    kind: "screen",
    value: "/app/deportes/abc123",
  });
  for (const bad of [
    "mioe://deportes/../ajustes",
    "mioe://deportes/abc?x=1",
    "mioe://deportes/%2fadmin",
  ])
    assert.equal(verifiedDestination(bad, origin), null);
});
