"use client";

import { AreaErrorScreen } from "@/shared/ui/ErrorScreen";

type Props = { reset: () => void };

export default function MemberErrorPage({ reset }: Props) {
  return <AreaErrorScreen reset={reset} />;
}
