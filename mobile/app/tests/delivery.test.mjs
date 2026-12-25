import assert from "node:assert/strict";
import test from "node:test";
import { buildMovement, emptyDraft, readDraft, review } from "../src/operations/delivery.ts";

const reservation = {
  scope: "actor",
  id: "reserva",
  collectorId: "responsable",
  status: "OUT",
  items: [
    {
      code: "OE-U-1",
      lineId: "unidades",
      unitId: "u1",
      name: "Espejo",
      quantity: 1,
      place: "Caja A",
    },
    {
      code: "OE-U-2",
      lineId: "unidades",
      unitId: "u2",
      name: "Espejo",
      quantity: 1,
      place: "Caja A",
    },
    {
      code: "OE-I-3",
      lineId: "cantidad",
      unitId: null,
      name: "Cable",
      quantity: 6,
      place: "Caja B",
    },
  ],
};
test("una devolución parcial conserva unidades, cantidades, daños y la clave del mismo movimiento", () => {
  const draft = {
    ...emptyDraft("peticion"),
    scans: ["OE-U-1", "OE-U-2", "OE-I-3"],
    damaged: ["OE-U-1"],
    quantities: { cantidad: 4 },
    damagedQuantities: { cantidad: 2 },
    note: "  Daño  ",
  };
  const payload = buildMovement(draft, reservation);
  assert.deepEqual(payload, {
    kind: "return",
    reservationId: "reserva",
    requestId: "peticion",
    note: "Daño",
    lines: [
      {
        lineId: "unidades",
        quantity: 2,
        damagedQuantity: 1,
        unitIds: ["u1", "u2"],
        damagedUnitIds: ["u1"],
      },
      { lineId: "cantidad", quantity: 4, damagedQuantity: 2, unitIds: [], damagedUnitIds: [] },
    ],
  });
  assert.deepEqual(
    readDraft(JSON.parse(JSON.stringify({ ...draft, pending: payload })))?.pending,
    payload,
  );
  assert.deepEqual(buildMovement(draft, { ...reservation, status: "CONFIRMED" }), {
    kind: "checkout",
    reservationId: "reserva",
    requestId: "peticion",
    collectorId: "responsable",
    barcodes: draft.scans,
  });
});

test("la salida exige todas las etiquetas distintas, incluso si se repite la última", () => {
  const checkout = { ...reservation, status: "CONFIRMED" };
  const draft = { ...emptyDraft("salida"), scans: ["OE-U-1", "OE-U-2", "OE-U-1"] };
  const partial = review(draft, checkout);
  assert.equal(partial.count, 2);
  assert.deepEqual(buildMovement(draft, checkout).barcodes, ["OE-U-1", "OE-U-2"]);
  assert.equal(partial.ready, false);
  assert.equal(review({ ...draft, scans: [...draft.scans, "OE-I-3"] }, checkout).ready, true);
});

test("una devolución puede ser parcial por cantidad aunque se hayan leído todas las etiquetas pendientes", () => {
  const delivery = {
    ...reservation,
    items: [
      { ...reservation.items[2], quantity: 0 },
      { ...reservation.items[2], code: "CABLE", lineId: "otro", quantity: 4 },
    ],
  };
  const draft = { ...emptyDraft("regreso"), scans: ["CABLE"], quantities: { otro: 2 } };
  const partial = review(draft, delivery);
  assert.equal(partial.items.length, 1);
  assert.equal(partial.count, 1);
  assert.equal(partial.ready, true);
  assert.equal(partial.partial, true);
  assert.equal(review({ ...draft, quantities: { otro: 4 } }, delivery).partial, false);
  assert.equal(review({ ...draft, quantities: { otro: 0 } }, delivery).error, "T-4202");
  assert.equal(review({ ...draft, damagedQuantities: { otro: 1 } }, delivery).error, "T-4209");
});
