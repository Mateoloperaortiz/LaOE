import { describe, expect, it } from "vitest";
import { scoreWordleGuess } from "@/modules/participation/domain/wordle-pure";
import { normalizeGameWord } from "@/modules/participation/game-word";
import { isWordleWord, wordleReward } from "@/modules/participation/wordle-rules";

describe("reglas de Wordle", () => {
  it("acepta vocales con tilde y diéresis, y preserva la Ñ compuesta o descompuesta", () => {
    expect(normalizeGameWord("  árbol  ")).toBe("ARBOL");
    expect(normalizeGameWord("agüés")).toBe("AGUES");
    expect(normalizeGameWord("nin\u0303os")).toBe("NIÑOS");
    expect(normalizeGameWord("niños")).not.toBe(normalizeGameWord("ninos"));
    expect(isWordleWord(normalizeGameWord("niños"))).toBe(true);
    expect(isWordleWord(normalizeGameWord("ca-sa"))).toBe(false);
    expect(isWordleWord("ABC1D")).toBe(false);
    expect(isWordleWord("ABCDEF")).toBe(false);
  });

  it("consume las letras exactas antes de repartir letras repetidas", () => {
    expect(scoreWordleGuess("LLAMA", "CALMA")).toEqual([
      "present",
      "absent",
      "present",
      "correct",
      "correct",
    ]);
    expect(scoreWordleGuess("CASAS", "SACAR")).toEqual([
      "present",
      "correct",
      "present",
      "correct",
      "absent",
    ]);
    expect(scoreWordleGuess("NIÑOS", "NINOS")).toEqual([
      "correct",
      "correct",
      "absent",
      "correct",
      "correct",
    ]);
    expect(scoreWordleGuess("CALMA", "CALMA")).toEqual(new Array(5).fill("correct"));
    expect(() => scoreWordleGuess("NO", "CALMA")).toThrow();
  });

  it("premia 6 a 1 puntos y no admite ordinales fuera de las seis oportunidades", () => {
    expect([1, 2, 3, 4, 5, 6].map(wordleReward)).toEqual([6, 5, 4, 3, 2, 1]);
    expect([0, 7, 1.5, -1, Number.NaN].map(wordleReward)).toEqual([0, 0, 0, 0, 0]);
  });
});
