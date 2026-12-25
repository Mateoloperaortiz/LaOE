"use client";

import { AreaErrorScreen } from "@/shared/ui/ErrorScreen";

type Props = { reset: () => void };

// Error en una página de /app (ADR-122): Next lo pinta dentro del layout del área, así que su
// navegación sigue en su sitio y el contenedor principal lo abre `MemberShell`.
export default function MemberErrorPage({ reset }: Props) {
  return <AreaErrorScreen reset={reset} />;
}
