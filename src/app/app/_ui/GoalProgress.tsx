import { COLLECTIVE_GOAL_METRICS, type listActiveGoals } from "@/modules/participation";
import { t, tLabels, tList } from "@/shared/copy";

type Goal = Awaited<ReturnType<typeof listActiveGoals>>[number];

/** Una meta colectiva y cuánto va (ADR-177). */
export function GoalProgress({ goal }: { goal: Goal }) {
  return (
    <>
      <span className="font-semibold">{goal.title}</span>
      <progress
        max={goal.target}
        value={Math.min(goal.progress, goal.target)}
        aria-label={goal.title}
      />
      <span className="text-secundario text-tinta-secundaria">
        {t("T-4976", { n: goal.progress, meta: goal.target })} ·{" "}
        {tLabels("T-4977", COLLECTIVE_GOAL_METRICS)[goal.metric]}
      </span>
      {goal.done ? <span className="font-semibold">{tList("T-4975")[1]}</span> : null}
    </>
  );
}
