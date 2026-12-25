import type { ReactNode } from "react";
import { AccessFrame } from "../_ui/AccessFrame";

import "./sign-in.css";

export default function Layout({ children }: { children: ReactNode }) {
  return <AccessFrame>{children}</AccessFrame>;
}
