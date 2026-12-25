import type { ReactNode } from "react";
import { AccessFrame } from "../_ui/AccessFrame";

export default function Layout({ children }: { children: ReactNode }) {
  return <AccessFrame>{children}</AccessFrame>;
}
