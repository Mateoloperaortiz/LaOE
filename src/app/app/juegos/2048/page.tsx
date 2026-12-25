import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { getTodayGame2048 } from "@/modules/participation";
import { Game2048 } from "@/modules/participation/components/Game2048";
import { t } from "@/shared/copy";
import { GamePage } from "../_ui/GamePage";
import { finishGame2048Action, startGame2048Action } from "./actions";

export const metadata: Metadata = { title: t("T-2630") };

export default async function Game2048Page() {
  const actor = await requireActor("/app/juegos/2048");
  const today = await getTodayGame2048(actor.personId);
  return (
    <GamePage title={t("T-2628")}>
      <Game2048
        key={`${today.day}:${today.availability}`}
        initial={today}
        onStart={startGame2048Action}
        onFinish={finishGame2048Action}
      />
    </GamePage>
  );
}
