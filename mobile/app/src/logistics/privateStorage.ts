import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  CryptoDigestAlgorithm,
  digestStringAsync,
} from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { changeQueue } from "./hostQueue";

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
function toBytes(value: string) {
  // encodeURIComponent da el UTF-8 en las versiones de Hermes sin TextEncoder.
  const binary = encodeURIComponent(value).replace(/%([0-9a-f]{2})/gi, (_match, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
function fromBytes(bytes: Uint8Array) {
  return decodeURIComponent(
    Array.from(bytes, (b) => `%${b.toString(16).padStart(2, "0")}`).join(""),
  );
}
export async function privateStorage(
  scope: string,
  namespace: "inventory" | "field" = "inventory",
) {
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, scope);
  const id = namespace === "field" ? `oe.field.queue.${hash}` : `oe.inventory.draft.${hash}`;
  const keyId = `oe.${namespace}.key.${hash}`;
  const lock = `${id}.storage`;
  async function key({ create }: { create: boolean }) {
    const stored = await SecureStore.getItemAsync(keyId, options);
    if (stored) return AESEncryptionKey.import(stored, "base64");
    if (!create) throw new Error("Missing private storage key");
    const generated = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(keyId, await generated.encoded("base64"), options);
    return generated;
  }
  return {
    id,
    read: () =>
      changeQueue(lock, async (): Promise<unknown> => {
        const raw = await AsyncStorage.getItem(id);
        if (raw === null) return null;
        const data = await aesDecryptAsync(
          AESSealedData.fromCombined(raw),
          await key({ create: false }),
        );
        return JSON.parse(fromBytes(data));
      }),
    write: (value: unknown) =>
      changeQueue(lock, async () => {
        if (value === null) {
          await AsyncStorage.removeItem(id);
          await SecureStore.deleteItemAsync(keyId, options);
          return;
        }
        const data = toBytes(JSON.stringify(value));
        const sealed = await aesEncryptAsync(data, await key({ create: true }));
        await AsyncStorage.setItem(id, await sealed.combined("base64"));
      }),
  };
}
