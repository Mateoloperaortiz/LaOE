import { WORDLE_DENIAL_COPY } from "@domain/participation/denial-copy";
import { normalizeGameWord } from "@domain/participation/game-word";
import type { WordleResult } from "@domain/participation/wordle-types";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { t } from "../copy";
import { useGame } from "./game";

export type WordleGame = ReturnType<typeof useWordle>;

export function useWordle(onSessionExpired: () => void) {
  const controller = useGame("wordle", onSessionExpired);
  const today = controller.day;
  const game = today?.game;
  const attempts = game?.attempts ?? [];
  const active = today?.availability === "AVAILABLE" && game?.status === "IN_PROGRESS";
  // Lo escrito vale solo para su turno: un intento nuevo o el cambio de día lo dejan en blanco.
  const turn = `${today?.day}:${game?.id}:${game?.attempts.length}`;
  const [entry, setEntry] = useState({ turn: "", word: "" });
  const draft = entry.turn === turn ? entry.word : "";
  const edit = (update: (word: string) => string) =>
    setEntry((previous) => ({
      turn,
      word: update(previous.turn === turn ? previous.word : "").slice(0, 5),
    }));
  function apply(result: WordleResult) {
    const { game: next } = result;
    if (next) controller.updateDay((day) => ({ ...day, game: next }));
    if (!result.ok) controller.setMessage(t(WORDLE_DENIAL_COPY[result.reason]));
  }
  return {
    controller: controller,
    locked: controller.locked,
    attempts,
    active,
    draft,
    write: (value: string) => edit(() => normalizeGameWord(value).replace(/[^A-ZÑ]/g, "")),
    add: (letter: string) => edit((word) => word + letter),
    erase: () => edit((word) => word.slice(0, -1)),
    start: () => controller.send("start", {}, apply),
    guess() {
      if (!active || !game || controller.locked) return;
      if (draft.length !== 5) {
        controller.setMessage(t("T-1243"));
        return;
      }
      controller.send(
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
