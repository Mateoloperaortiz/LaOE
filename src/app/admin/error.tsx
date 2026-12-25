"use client";

import { AreaErrorScreen } from "@/shared/ui/ErrorScreen";

type Props = { reset: () => void };

export default function AdminErrorPage({ reset }: Props) {
  return <AreaErrorScreen reset={reset} area="operation" />;
}
