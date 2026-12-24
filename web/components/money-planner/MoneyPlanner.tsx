"use client";

import { useEffect, useMemo, useState } from "react";
import { TextField } from "@datacrusade1999/riso-tape/react";
import { computeAffordDate, monthlyNet, rollForward, type Plan } from "../../lib/money-planner";
import { EMPTY_PLAN, loadPlan, savePlan } from "../../lib/money-planner-storage";
import { todayIso } from "../../lib/money-planner-dates";
import { Band, Section } from "../tools/Band";
import { ExpenseTable } from "./ExpenseTable";
import { ResultPanel } from "./ResultPanel";

function toNumber(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

// An untouched form gets no result panel — not even "price must be more than
// zero", which reads as a complaint about a form nobody has filled in yet.
// Compared field by field rather than against EMPTY_PLAN by identity, because a
// plan loaded from storage is a different object with the same contents.
function isUntouched(plan: Plan): boolean {
  return (
    Number.isNaN(plan.balance) &&
    Number.isNaN(plan.salary) &&
    Number.isNaN(plan.payDay) &&
    plan.expenses.length === 0 &&
    plan.target.name === "" &&
    Number.isNaN(plan.target.price)
  );
}

export function MoneyPlanner() {
  const [plan, setPlan] = useState<Plan>(EMPTY_PLAN);
  // Captured once per mount rather than read in render: the same date has to
  // back every calculation this session, and render must stay pure.
  const [today] = useState(() => todayIso());

  // Post-mount, never during render — reading localStorage while rendering
  // produces markup the server never sent, and React reports a mismatch.
  useEffect(() => {
    const saved = loadPlan();
    if (saved) {
      // Every nextDue in a plan left alone for a month is in the past. Roll
      // them to their next real occurrence so the form is not showing dates
      // that have gone by. This lands in state and, via the save effect
      // below, gets written back to storage so the rolled-forward dates are
      // what's there next time.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlan(rollForward(saved, today));
    }
  }, [today]);

  useEffect(() => {
    const handle = setTimeout(() => savePlan(plan), 300);
    return () => clearTimeout(handle);
  }, [plan]);

  const result = useMemo(() => computeAffordDate(plan, today), [plan, today]);
  const net = useMemo(() => monthlyNet(plan), [plan]);

  const target = (patch: Partial<Plan["target"]>) => setPlan({ ...plan, target: { ...plan.target, ...patch } });

  return (
    <Band>
      <div className="grid items-start gap-x-12 gap-y-14 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-12 lg:col-span-7">
          <Section label="Your money">
            <div className="grid grid-cols-2 items-end gap-5 sm:grid-cols-3">
              <TextField
                label="Balance today"
                type="number"
                placeholder="0"
                inputMode="numeric"
                value={Number.isNaN(plan.balance) ? "" : plan.balance}
                onChange={(event) => setPlan({ ...plan, balance: toNumber(event.target.value) })}
              />
              <TextField
                label="Monthly salary"
                type="number"
                placeholder="0"
                inputMode="numeric"
                value={Number.isNaN(plan.salary) ? "" : plan.salary}
                onChange={(event) => setPlan({ ...plan, salary: toNumber(event.target.value) })}
              />
              <TextField
                label="Pay day"
                type="number"
                placeholder="1"
                inputMode="numeric"
                min={1}
                max={31}
                value={Number.isNaN(plan.payDay) ? "" : plan.payDay}
                onChange={(event) => setPlan({ ...plan, payDay: toNumber(event.target.value) })}
              />
            </div>
          </Section>

          <Section label="What you want">
            <div className="grid items-end gap-5 sm:grid-cols-2">
              <TextField
                label="What are you buying"
                value={plan.target.name}
                onChange={(event) => target({ name: event.target.value })}
              />
              <TextField
                label="Price"
                type="number"
                placeholder="0"
                inputMode="numeric"
                value={Number.isNaN(plan.target.price) ? "" : plan.target.price}
                onChange={(event) => target({ price: toNumber(event.target.value) })}
              />
            </div>
          </Section>

          <Section label="Expenses">
            <ExpenseTable
              expenses={plan.expenses}
              today={today}
              onChange={(expenses) => setPlan({ ...plan, expenses })}
            />
          </Section>
        </div>

        {/* min-w-0: a grid item will not shrink below its content by default, so
          * an open breakdown table would widen the one-column phone layout
          * (and the form beside it) past the screen. This keeps it at the
          * track width and lets the table scroll inside its own box. */}
        <div className="flex min-w-0 flex-col gap-8 lg:col-span-5">
          {isUntouched(plan) ? null : (
            <ResultPanel
              result={result}
              targetName={plan.target.name}
              price={plan.target.price}
              net={net}
              today={today}
            />
          )}
        </div>
      </div>
    </Band>
  );
}
