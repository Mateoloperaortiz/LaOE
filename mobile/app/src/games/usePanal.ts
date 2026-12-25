import { useEffect, useState } from "react";
import { PANAL_DENIAL_COPY } from "@/modules/participation/denial-copy";
import { normalizeGameWord } from "@/modules/participation/game-word";
import {
  isPanalPangram,
  PANAL_MAX_WORD_LENGTH,
  panalWordError,
  panalWordScore,
} from "@/modules/participation/panal-engine";
import type { PanalResult } from "@/modules/participation/panal-types";
import { t } from "../copy";
import { prizeLabel } from "./prizeLabel";
import { useGame } from "./useGame";

export type PanalGame = ReturnType<typeof usePanal>;

function wordMessage(word: string, added: boolean) {
  if (!added) return t("T-2745");
  return t(isPanalPangram(word) ? "T-2744" : "T-2743", { palabra: word, n: panalWordScore(word) });
}

export function usePanal() {
  const controller = useGame("panal");
  const today = controller.day;
  const game = today?.game;
  const puzzle = today?.puzzle;
  const [draft, setDraft] = useState("");
  const [outer, setOuter] = useState<string[]>([]);
  useEffect(() => {
    setOuter(Array.from(puzzle?.letters ?? "").filter((letter) => letter !== puzzle?.center));
    setDraft("");
  }, [puzzle?.letters, puzzle?.center]);
  const active =
    !!game && !game.complete && today?.availability === "AVAILABLE" && !controller.locked;
  function apply(result: PanalResult, word?: string) {
    const { game: next } = result;
    if (next) controller.updateDay((day) => ({ ...day, game: next }));
    if (!result.ok) {
      controller.setMessage(t(PANAL_DENIAL_COPY[result.reason]));
      return;
    }
    setDraft("");
    const gained = result.game.points - (game?.points ?? 0);
    const gain = gained > 0 ? t("T-3009", { premio: prizeLabel(gained) }) : "";
    const confirmation = word ? wordMessage(word, result.added) : "";
    controller.setMessage([confirmation, gain].filter(Boolean).join(" "));
  }
  function submit() {
    if (!game || !puzzle || !active) return;
    const word = normalizeGameWord(draft);
    const error = panalWordError(word, puzzle.letters, puzzle.center);
    if (error) {
      controller.setMessage(t(PANAL_DENIAL_COPY[error]));
      return;
    }
    if (game.words.includes(word)) {
      controller.setMessage(t("T-2745"));
      return;
    }
    controller.send<PanalResult>("word", { gameId: game.id, word }, (result) =>
      apply(result, word),
    );
  }
  function shuffle() {
    const next = [...outer];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.join("") === outer.join("") && next.length) next.push(...next.splice(0, 1));
    setOuter(next);
  }
  return {
    controller,
    locked: controller.locked,
    active,
    draft,
    write: (value: string) => setDraft(normalizeGameWord(value).slice(0, PANAL_MAX_WORD_LENGTH)),
    add: (letter: string) => setDraft((value) => (value + letter).slice(0, PANAL_MAX_WORD_LENGTH)),
    erase: () => setDraft(draft.slice(0, -1)),
    outer,
    shuffle,
    submit,
    start: () => controller.send("start", { day: today?.day }, apply),
  };
}
