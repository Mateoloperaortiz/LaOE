import { expect, test } from "vitest";
import { parseSource, sourceParam } from "@/app/_lib/source-param";

test("el cargo de Logística se lee como se escribió", () => {
  const raw = sourceParam({ kind: "MACROEVENT_APPOINTMENT", id: "abc" });
  expect(parseSource(raw)).toEqual({ sourceKind: "MACROEVENT_APPOINTMENT", sourceId: "abc" });
});

test.each([
  "",
  "COMMITTEE_ASSIGNMENT",
  "COMMITTEE_ASSIGNMENT:",
  "COMMITTEE:abc",
  "COMMITTEE_ASSIGNMENT:abc:def",
  `COMMITTEE_ASSIGNMENT:${"a".repeat(81)}`,
])("«%s» no nombra un cargo", (raw) => {
  expect(parseSource(raw)).toBeNull();
});
