import assert from "node:assert/strict";
import test from "node:test";
import { reminderTime, returnSchedule } from "../src/logistics/returnSchedule.ts";

const due = "2027-03-16T13:00:00-05:00";
const later = "2027-03-16T15:00:00-05:00";
const loan = { id: "prestamo-sintetico", endsAt: due };
const before = Date.parse("2027-03-16T12:00:00-05:00");
const scheduled = new Map([[loan.id, due]]);
test("se programa media hora antes en el instante correcto, sin depender de la zona del teléfono", () => {
  assert.equal(new Date(reminderTime(due)).toISOString(), "2027-03-16T17:30:00.000Z");
  assert.deepEqual(returnSchedule([loan.id], [loan], new Map(), before), {
    keep: [loan.id],
    schedule: [loan],
    cancel: [],
  });
});
test("un préstamo sin aviso elegido no se programa; seguir prestado conserva el aviso sin duplicarlo", () => {
  assert.deepEqual(returnSchedule([], [loan], new Map(), before), {
    keep: [],
    schedule: [],
    cancel: [],
  });
  assert.deepEqual(returnSchedule([loan.id], [loan], scheduled, before), {
    keep: [loan.id],
    schedule: [],
    cancel: [],
  });
});
test("corrige la fecha con el mismo identificador y cancela al devolver todos los materiales", () => {
  const extended = { ...loan, endsAt: later };
  assert.deepEqual(returnSchedule([loan.id], [extended], scheduled, before).schedule, [extended]);
  assert.deepEqual(returnSchedule([loan.id], [], scheduled, before), {
    keep: [],
    schedule: [],
    cancel: [loan.id],
  });
});
test("una fecha adelantada no dispara de inmediato ni vuelve a crear un aviso ya entregado", () => {
  const past = reminderTime(due) + 1;
  assert.deepEqual(returnSchedule([loan.id], [loan], new Map([[loan.id, later]]), past), {
    keep: [loan.id],
    schedule: [],
    cancel: [loan.id],
  });
  assert.deepEqual(returnSchedule([loan.id], [loan], new Map(), past).schedule, []);
  // Una prórroga conocida después de la hora anterior recupera la elección personal.
  assert.deepEqual(
    returnSchedule([loan.id], [{ ...loan, endsAt: later }], new Map(), past).schedule,
    [{ ...loan, endsAt: later }],
  );
});
