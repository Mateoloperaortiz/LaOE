import { normalizePanalWord } from "@domain/participation/panal-engine";
import type { WordleResult } from "@domain/participation/wordle-types";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { t } from "../copy";
import { wordleError } from "./errors";
import { useGame } from "./game";

export type WordleGame = ReturnType<typeof useWordle>;

export function useWordle(onSessionExpired: () => void) {
  const c = useGame("wordle", onSessionExpired);
  const today = c.day;
  const game = today?.game;
  const attempts = game?.attempts ?? [];
  const active = today?.availability === "AVAILABLE" && game?.status === "IN_PROGRESS";
  // Lo escrito vale solo para su turno: un intento nuevo o el cambio de día lo dejan en blanco.
  const turn = `${today?.day}:${game?.id}:${game?.attempts.length}`;
  const [entry, setEntry] = useState({ turn: "", word: "" });
  const draft = entry.turn === turn ? entry.word : "";
  const setDraft = (update: (word: string) => string) =>
    setEntry((previous) => ({
      turn,
      word: update(previous.turn === turn ? previous.word : "").slice(0, 5),
    }));
  function apply(result: WordleResult) {
    if (result.game) {
      const next = result.game;
      c.setDay((previous) => previous && { ...previous, game: next });
    }
    if (!result.ok) c.setMessage(t(wordleError[result.reason]));
    else setDraft(() => "");
  }
  return {
    controller: c,
    locked: c.locked,
    attempts,
    active,
    draft,
    write: (value: string) => setDraft(() => normalizePanalWord(value).replace(/[^A-ZÑ]/g, "")),
    add: (letter: string) => setDraft((word) => word + letter),
    erase: () => setDraft((word) => word.slice(0, -1)),
    start: () => c.send("start", {}, apply),
    guess() {
      if (!active || !game || c.locked) return;
      if (draft.length !== 5) {
        c.setMessage(t("T-1243"));
        return;
      }
      c.send(
        "guess",
        {
          gameId: game.id,
          guess: draft,
          requestId: randomUUID(),
          expectedAttempt: attempts.length + 1,
        },
        apply,
      );
    },
  };
}
