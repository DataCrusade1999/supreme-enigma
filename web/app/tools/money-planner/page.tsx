import { MoneyPlanner } from "../../../components/money-planner/MoneyPlanner";
import { ToolBanner } from "../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../components/tools/ToolFrame";

export default function MoneyPlannerPage() {
  return (
    <ToolFrame tool="money-planner">
      <ToolBanner
        tool="money-planner"
        title="Money Planner"
        lead="What you have, what you earn, what you spend, and the date the thing you want is yours without leaving the next pay cycle short."
      />
      <MoneyPlanner />
    </ToolFrame>
  );
}
