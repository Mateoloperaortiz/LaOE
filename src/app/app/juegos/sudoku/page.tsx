import type { Metadata } from "next";
import { requireActor } from "@/modules/identity";
import { getTodaySudoku } from "@/modules/participation";
import { Sudoku } from "@/modules/participation/components/Sudoku";
import { t } from "@/shared/copy";
import { GamePage } from "../_ui/GamePage";
import { abandonSudokuAction, finishSudokuAction, startSudokuAction } from "./actions";

// La solución solo llega al navegador si la partida abierta es con ayudas (ADR-078).

export const metadata: Metadata = { title: t("T-2677") };

export default async function SudokuPage() {
  const actor = await requireActor("/app/juegos/sudoku");
  const today = await getTodaySudoku(actor.personId);
  return (
    <GamePage title={t("T-2675")}>
      <Sudoku
        key={`${today.day}:${today.availability}`}
        initial={today}
        onStart={startSudokuAction}
        onFinish={finishSudokuAction}
        onAbandon={abandonSudokuAction}
      />
    </GamePage>
  );
}
