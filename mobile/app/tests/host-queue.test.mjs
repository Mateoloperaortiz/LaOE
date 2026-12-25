import assert from "node:assert/strict";
import test from "node:test";
import {
  enqueue,
  flushQueue,
  looksLikeCarnet,
  MAX_PENDING,
  submitHostScan,
} from "../src/logistics/hostQueue.ts";

function memory() {
  let saved = [];
  return {
    read: async () => structuredClone(saved),
    write: async (v) => {
      saved = structuredClone(v);
    },
  };
}
const token = (c) => `oe2.${c.repeat(32)}`;
const signal = () => new AbortController().signal;

test("el anfitrión solo pone en cola el formato de un carnet de la casa", () => {
  for (const valid of [token("q"), `oe1.abcdefghijk.12345.${"A".repeat(43)}`])
    assert.equal(looksLikeCarnet(valid), true);
  for (const other of ["/a/abcdefghij", "https://otra.test/", `${token("A")}.`, "oe1.x.2.sig"])
    assert.equal(looksLikeCarnet(other), false);
});
test("la cola durable conserva el orden y una respuesta perdida se reintenta con el mismo carnet", async () => {
  const db = memory();
  const id = "A";
  await Promise.all([
    enqueue(id, db, token("A"), 3),
    enqueue(id, db, token("A"), 4),
    enqueue(id, db, token("B"), 5),
  ]);
  const received = [];
  const seen = new Set();
  await assert.rejects(
    flushQueue(
      id,
      db,
      async (v) => {
        seen.add(v);
        throw new Error("sin señal");
      },
      signal(),
      () => {},
    ),
  );
  assert.deepEqual(
    (await db.read()).map((e) => e.at),
    [3, 5],
  );
  await flushQueue(
    id,
    db,
    async (v) => {
      seen.add(v);
      return { ok: v === token("A"), message: v === token("A") ? "registrada" : "carnet revocado" };
    },
    signal(),
    (result, at) => received.push([result.ok, at]),
  );
  assert.equal(seen.size, 2);
  assert.deepEqual(received, [
    [true, 3],
    [false, 5],
  ]);
  assert.deepEqual(await db.read(), []);
});
test("no se pierde una lectura al llenarse la cola ni se confirma una escritura que falló", async () => {
  const store = memory();
  await store.write(Array.from({ length: MAX_PENDING }, (_, i) => ({ token: String(i), at: i })));
  assert.deepEqual(await enqueue("full", store, token("C"), 500), {
    full: true,
    count: MAX_PENDING,
  });
  assert.equal((await store.read())[0].at, 0);
  const broken = {
    read: async () => [],
    write: async () => {
      throw new Error("disco lleno");
    },
  };
  await assert.rejects(enqueue("broken", broken, token("D"), 1));
});
test("dos consolas sincronizando una ocasión comparten secuencia y las cuentas conservan colas propias", async () => {
  const a = memory();
  const b = memory();
  await enqueue("user1", a, token("A"), 1);
  await enqueue("user2", b, token("B"), 2);
  let calls = 0;
  const send = async () => {
    calls++;
    return { ok: true, message: "ok" };
  };
  await Promise.all([
    flushQueue("user1", a, send, signal(), () => {}),
    flushQueue("user1", a, send, signal(), () => {}),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(await a.read(), []);
  assert.equal((await b.read()).length, 1);
});

test("salir mientras se envía conserva el carnet para su operador y detiene el siguiente envío", async () => {
  const store = memory();
  const controller = new AbortController();
  const first = await submitHostScan(
    "operator-A",
    store,
    token("Z"),
    17,
    controller.signal,
    async (queued) => {
      assert.equal(queued, false);
      assert.equal((await store.read())[0].at, 17);
      controller.abort();
      throw new Error("se cerró la pantalla");
    },
  );
  assert.equal(first.kind, "queued");
  let laterCalls = 0;
  await flushQueue(
    "operator-A",
    store,
    async () => {
      laterCalls++;
      return { ok: true, message: "hecho" };
    },
    controller.signal,
    () => {},
  );
  assert.equal(laterCalls, 0);
  assert.equal((await store.read()).length, 1);
  const retry = await submitHostScan(
    "operator-A",
    store,
    token("Z"),
    19,
    signal(),
    async (queued) => {
      assert.equal(queued, true);
      return { ok: true, message: "hecho" };
    },
  );
  assert.equal(retry.kind, "result");
  assert.deepEqual(await store.read(), []);
});
