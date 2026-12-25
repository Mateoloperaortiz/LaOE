import AsyncStorage from "@react-native-async-storage/async-storage";

// Solo se guarda el borrador del último tablero de cada juego. Para leerlo se necesita la partida
// abierta devuelta a la cuenta actual por la casa. No se guarda correo, semilla ni solución.
type Game = "2048" | "sudoku";
const keys: Record<Game, string> = { "2048": "mi-oe.game.2048", sudoku: "mi-oe.game.sudoku" };
const queues: Partial<Record<Game, Promise<void>>> = {};

export async function readGame(game: Game, id: string): Promise<unknown> {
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
