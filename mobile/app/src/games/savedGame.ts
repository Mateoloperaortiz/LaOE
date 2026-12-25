import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

// Solo se guarda el borrador del último tablero de cada juego. Para leerlo se necesita la partida
// abierta devuelta a la cuenta actual por la casa. No se guarda correo, semilla ni solución.
type Game = "2048" | "sudoku";
const keys: Record<Game, string> = { "2048": "mi-oe.game.2048", sudoku: "mi-oe.game.sudoku" };
const queues: Partial<Record<Game, Promise<void>>> = {};

async function readGame(game: Game, id: string): Promise<unknown> {
  try {
    await queues[game];
    const raw = await AsyncStorage.getItem(keys[game]);
    if (!raw) return undefined;
    const entry = JSON.parse(raw);
    return entry?.id === id ? entry.play : undefined;
  } catch {
    return undefined;
  }
}

export function saveGame(game: Game, id: string, play: unknown) {
  const write = () => AsyncStorage.setItem(keys[game], JSON.stringify({ id, play }));
  queues[game] = (queues[game] ?? Promise.resolve()).then(write).catch(() => {});
}
export function clearGame(game: Game) {
  const remove = () => AsyncStorage.removeItem(keys[game]);
  queues[game] = (queues[game] ?? Promise.resolve()).then(remove).catch(() => {});
}

type SavedRun = { id: string; rulesVersion: string };

/** El tablero de la partida abierta: retoma lo guardado con esas reglas y no pisa el que ya se juega. */
export function useSavedRun<Run extends SavedRun, Board extends { run: Run }>(
  game: Game,
  rulesVersion: string,
  run: Run | null | undefined,
  restore: (run: Run, saved: unknown) => Board,
) {
  const [board, setBoard] = useState<Board | null>(null);
  const adopted = board?.run.id;
  useEffect(() => {
    if (!run) {
      setBoard(null);
      return;
    }
    if (adopted === run.id) return;
    let current = true;
    void readGame(game, run.id).then((saved) => {
      if (!current || run.rulesVersion !== rulesVersion) return;
      const restored = restore(run, saved);
      setBoard((previous) => (previous?.run.id === run.id ? previous : restored));
    });
    return () => {
      current = false;
    };
  }, [game, rulesVersion, run, restore, adopted]);
  return [board, setBoard] as const;
}
