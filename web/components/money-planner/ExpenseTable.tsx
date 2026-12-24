"use client";

import { Button, TextField } from "@datacrusade1999/riso-tape/react";
import type { Expense } from "../../lib/money-planner";
import type { IsoDate } from "../../lib/money-planner-dates";

// A cleared number input reads as "". Number("") is 0, which is a valid amount
// and a valid-looking plan, so the answer would quietly change mid-edit. NaN
// fails validation instead, and the page shows what is wrong.
function toNumber(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}

// crypto.randomUUID is undefined outside a secure context (plain http:// on a
// LAN), so Add would throw. The fallback only needs to be unique within this
// browser tab's list, not cryptographically strong.
function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ExpenseTable({
  expenses,
  today,
  onChange,
}: {
  expenses: Expense[];
  today: IsoDate;
  onChange: (next: Expense[]) => void;
}) {
  function replace(index: number, patch: Partial<Expense>) {
    onChange(expenses.map((expense, i) => (i === index ? { ...expense, ...patch } : expense)));
  }

  return (
    <>
      {expenses.length === 0 ? (
        <p>No expenses yet.</p>
      ) : (
        <ul className="tool-list">
          {expenses.map((expense, index) => (
            <li key={expense.id} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-[1.2fr_1fr_1fr_1.25fr]">
                <TextField
                  label="Name"
                  aria-label={`Expense ${index + 1} name`}
                  value={expense.name}
                  onChange={(event) => replace(index, { name: event.target.value })}
                />
                <TextField
                  label="Amount"
                  aria-label={`Expense ${index + 1} amount`}
                  type="number"
                  placeholder="0"
                  inputMode="numeric"
                  value={Number.isNaN(expense.amount) ? "" : expense.amount}
                  onChange={(event) => replace(index, { amount: toNumber(event.target.value) })}
                />
                <TextField
                  label="Every (months)"
                  aria-label={`Expense ${index + 1} repeats every (months)`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={Number.isNaN(expense.everyMonths) ? "" : expense.everyMonths}
                  onChange={(event) => replace(index, { everyMonths: toNumber(event.target.value) })}
                />
                <TextField
                  label="Next due"
                  aria-label={`Expense ${index + 1} next due`}
                  type="date"
                  value={expense.nextDue}
                  onChange={(event) => {
                    const nextDue = event.target.value;
                    // A directly edited next-due is a new anchor chosen on
                    // purpose, not a rollForward clamp — the anchor day moves
                    // with it.
                    const anchorDay =
                      nextDue.length === 10 ? Number(nextDue.slice(8, 10)) : expense.anchorDay;
                    replace(index, { nextDue, anchorDay });
                  }}
                />
              </div>
              <div>
                <Button
                  variant="quiet-danger"
                  aria-label={`Remove ${expense.name.trim() || `expense ${index + 1}`}`}
                  onClick={() => onChange(expenses.filter((_, i) => i !== index))}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div>
        <Button
          onClick={() =>
            onChange([
              ...expenses,
              {
                id: newId(),
                name: "",
                // Blank rather than 0, for the same reason as the page's fields.
                amount: Number.NaN,
                everyMonths: 1,
                nextDue: today,
                anchorDay: Number(today.slice(8, 10)),
              },
            ])
          }
        >
          Add expense
        </Button>
      </div>
    </>
  );
}
