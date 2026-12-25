import assert from "node:assert/strict";
import test from "node:test";
import { watchClock } from "../src/games/watchClock.ts";

test("Color sólo acredita los intervalos visibles de la misma ronda", () => {
  const clock = watchClock(3000);
  clock.visible(900);
  clock.hidden(1900);
  clock.hidden(2000);
  assert.equal(clock.left(90000), 2000);
  clock.visible(90000);
  clock.visible(90100);
  assert.equal(clock.left(90550), 1450);
  clock.hidden(90550);
  clock.visible(200000);
  assert.equal(clock.left(201449), 1);
  assert.equal(clock.left(201450), 0);
});
