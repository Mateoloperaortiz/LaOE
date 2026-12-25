import { privateStorage } from "../privateStorage";
import { type Entry, looksLikeCarnet, type QueueStore } from "./hostQueue";

export async function hostStorage(scope: string): Promise<{ id: string; store: QueueStore }> {
  const encrypted = await privateStorage(scope, "field");
  const store: QueueStore = {
    async read() {
      const value = await encrypted.read();
      if (value === null) return [];
      if (
        !Array.isArray(value) ||
        !value.every(
          (entry: Entry) =>
            entry &&
            typeof entry.token === "string" &&
            looksLikeCarnet(entry.token) &&
            Number.isFinite(entry.at),
        )
      )
        throw new Error("Invalid field queue");
      return value;
    },
    write: (list) => encrypted.write(list.length ? list : null),
  };
  return { id: encrypted.id, store };
}
