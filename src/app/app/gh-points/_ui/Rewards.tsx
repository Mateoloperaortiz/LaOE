import type { listRewardsFor } from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { claimRewardAction } from "../actions";

type Reward = Awaited<ReturnType<typeof listRewardsFor>>[number];

function RewardStatus({ reward, total }: { reward: Reward; total: number }) {
  const [, claim, claimed, delivered] = tList("T-4978");
  if (reward.claimedAt || reward.deliveredAt) {
    return (
      <span className="etiqueta-corta text-tinta-secundaria">
        {reward.deliveredAt ? delivered : claimed}
      </span>
    );
  }
  if (total < reward.points) {
    return (
      <span className="text-secundario text-tinta-secundaria">
        {t("T-4979", { n: reward.points - total })}
      </span>
    );
  }
  return (
    <ActionForm action={claimRewardAction}>
      <input type="hidden" name="rewardId" value={reward.id} />
      <AdminSubmitButton type="submit" className="boton-primario self-start">
        {claim}
      </AdminSubmitButton>
    </ActionForm>
  );
}

/** Recompensas por umbral (ADR-177): reclamar no gasta puntos. */
export function Rewards({
  rewards,
  total,
  claimed,
  error,
}: {
  rewards: readonly Reward[];
  total: number;
  claimed: boolean;
  error: string;
}) {
  return (
    <section id="recompensas" aria-labelledby="recompensas-titulo" className="flex flex-col gap-3">
      <h2 id="recompensas-titulo" className="text-display-md">
        {tList("T-4978")[0]}
      </h2>
      <DoneNotice>{claimed ? t("T-259") : null}</DoneNotice>
      <ErrorNotice>{error}</ErrorNotice>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rewards.map((reward) => (
          <li key={reward.id} className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{reward.title}</span>
              <span className="text-secundario text-tinta-secundaria">
                {t("T-3436", { n: reward.points })}
              </span>
            </div>
            {reward.description ? <p className="text-sm">{reward.description}</p> : null}
            <progress
              max={reward.points}
              value={Math.min(total, reward.points)}
              aria-label={reward.title}
            />
            <RewardStatus reward={reward} total={total} />
          </li>
        ))}
      </ul>
    </section>
  );
}
