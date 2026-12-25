import { describeUserAgent } from "@/modules/identity";

export function deviceName(userAgent: string | null, fallback: string): string {
  const { browser, os } = describeUserAgent(userAgent);
  return [browser, os].filter(Boolean).join(" en ") || fallback;
}
