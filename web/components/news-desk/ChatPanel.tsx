"use client";

import { useState, type FormEvent } from "react";
import { Button, TextField } from "@datacrusade1999/riso-tape/react";
import type { AnswerEvent, AskEvent, ChartQuery } from "../../lib/news-desk/chat-types";
import { readNdjson } from "../../lib/news-desk/ndjson";
import type { IndicatorValue } from "../../lib/news-desk/types";
import { errorText, isRefusal } from "../../lib/refusals";
import { Card } from "../tools/Band";
import { ErrorText } from "../tools/ErrorText";
import { SeriesChart } from "./SeriesChart";

/** For ErrorText: a refusal keeps its code; any other failure says what it stopped. */
const failure = (what: string, error: unknown, status: number) =>
  isRefusal(error) ? error : `${what}: ${errorText(error) ?? `status ${status}`}`;

type Entry = { id: number; question: string; steps: string[]; answer?: AnswerEvent; error?: string; done: boolean };

export function ChatPanel({ onPinned }: { onPinned: (row: IndicatorValue) => void }) {
  const [open, setOpen] = useState(false);
  // Kept while the tab is open so earlier answers can be scrolled back to and
  // pinned; none of it is sent with the next question (spec §7.1).
  const [entries, setEntries] = useState<Entry[]>([]);
  const [question, setQuestion] = useState("");
  const busy = entries.some((e) => !e.done);

  function update(id: number, change: (e: Entry) => Entry) {
    setEntries((all) => all.map((e) => (e.id === id ? change(e) : e)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    const id = Date.now();
    setEntries((all) => [...all, { id, question: q, steps: [], done: false }]);
    setQuestion("");
    try {
      const res = await fetch("/api/news-desk/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        update(id, (e) => ({ ...e, error: failure("Could not ask", body?.error, res.status) }));
        return;
      }
      await readNdjson(res.body, (raw) => {
        const ev = raw as AskEvent;
        if (ev.type === "step") update(id, (e) => ({ ...e, steps: [...e.steps, ev.label] }));
        else if (ev.type === "answer") update(id, (e) => ({ ...e, answer: ev }));
        else if (ev.type === "error") update(id, (e) => ({ ...e, error: ev.message }));
      });
    } catch {
      update(id, (e) => ({ ...e, error: e.error ?? "The connection dropped before the answer arrived." }));
    } finally {
      update(id, (e) => ({ ...e, done: true, error: e.error ?? (e.answer ? undefined : "The answer did not arrive.") }));
    }
  }

  return (
    <>
      <Button aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Ask MoSPI
      </Button>
      {open && (
        <Card className="tool-chat">
          <section aria-label="Ask MoSPI" className="flex min-h-0 flex-1 flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="tool-heading">Ask MoSPI</h2>
              <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
            </div>
            <div className="tool-chat-answers">
              {entries.length === 0 && (
                <p>Ask about Indian official statistics: prices, output, jobs, national accounts.</p>
              )}
              {entries.map((e) => (
                <article key={e.id} className="flex flex-col gap-3">
                  <h3 className="text-xl">{e.question}</h3>
                  {e.steps.length > 0 && (
                    <ul className="tool-note">
                      {e.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                  {e.answer && (
                    <>
                      <p className="whitespace-pre-wrap">{e.answer.text}</p>
                      {e.answer.chart && <SeriesChart {...e.answer.chart} />}
                      {e.answer.pinnable && e.answer.query && <PinForm query={e.answer.query} onPinned={onPinned} />}
                    </>
                  )}
                  {e.error && <p className="tool-error"><ErrorText error={e.error} /></p>}
                </article>
              ))}
            </div>
            <form onSubmit={submit} className="tool-chat-ask">
              <TextField
                label="Question"
                helper="Each question is answered on its own."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={500}
              />
              <Button type="submit" variant="primary" disabled={busy}>Ask</Button>
            </form>
          </section>
        </Card>
      )}
    </>
  );
}

function PinForm({ query, onPinned }: { query: ChartQuery; onPinned: (row: IndicatorValue) => void }) {
  const [label, setLabel] = useState(query.title);
  const [status, setStatus] = useState<{ saving: boolean; message?: string; done?: boolean }>({ saving: false });

  async function pin(event: FormEvent) {
    event.preventDefault();
    // Enter in the field submits even while the button is disabled.
    if (status.saving || !label.trim()) return;
    setStatus({ saving: true });
    const { title: _title, ...rest } = query;
    void _title;
    try {
      const res = await fetch("/api/news-desk/indicators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim(), ...rest }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setStatus({ saving: false, message: failure("Could not pin", body?.error, res.status) });
        return;
      }
      onPinned(body.indicator as IndicatorValue);
      setStatus({ saving: false, done: true, message: "Pinned. It fills in on the next Refresh." });
    } catch {
      setStatus({ saving: false, message: "Could not pin: network error" });
    }
  }

  if (status.done) return <p className="font-bold">{status.message}</p>;
  return (
    <form onSubmit={pin} className="flex flex-col gap-3">
      <div className="tool-chat-pin">
        <TextField label="Indicator name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
        <Button type="submit" disabled={status.saving || !label.trim()}>Pin</Button>
      </div>
      {status.message && <p className="tool-error"><ErrorText error={status.message} /></p>}
    </form>
  );
}
