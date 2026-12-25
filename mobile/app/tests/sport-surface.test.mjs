import assert from "node:assert/strict";
import test from "node:test";
import { sportSurfaceState, sportSurfaceTitle } from "../../../src/shared/sport-surface.ts";
import texts from "../src/copy.generated.json" with { type: "json" };

const text = (id, vars = {}) => texts[id].replace(/\{(\w+)\}/g, (_, key) => vars[key]);
const match = {
  title: "Encuentro de prueba",
  opponent: "Equipo visitante",
  sport: "Voleibol",
  version: 7,
  scoreMode: "sets",
  status: "live",
  score: { home: 14, away: 12, homeSets: 1, awaySets: 0, period: "Segundo set" },
};
test("la agenda no inventa un 0–0 mientras nadie cubra el partido", () => {
  assert.equal(sportSurfaceState({ ...match, status: "scheduled" }, text), null);
  assert.equal(sportSurfaceTitle({ ...match, opponent: null }, text), "Encuentro de prueba");
});
test("el marcador distingue los sets ganados de los puntos del set en juego", () => {
  assert.deepEqual(sportSurfaceState(match, text), {
    title: "OE vs. Equipo visitante",
    score: "1–0",
    detail: "En vivo · Voleibol · Segundo set · Set actual 14–12",
    version: 7,
  });
  assert.match(sportSurfaceState({ ...match, status: "final" }, text).detail, /^Final/);
  assert.doesNotMatch(sportSurfaceState({ ...match, status: "final" }, text).detail, /Set actual/);
});
