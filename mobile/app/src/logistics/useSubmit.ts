import { useRef, useState } from "react";
import { errorMessage, runCommand } from "../api";

type Values = Record<string, string>;
export function useSubmit() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function send(id: string, values: Values, success: (href: string) => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { href } = await runCommand(id, values);
      success(href);
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { send, busy, message };
}
