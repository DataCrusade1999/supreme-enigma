"use client";

import { useState } from "react";
import { Button, Chip } from "@datacrusade1999/riso-tape/react";
import { ErrorText } from "../tools/ErrorText";

export function SendButton({ slug }: { slug: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSend() {
    if (!window.confirm("Send this issue to all subscribers now? This cannot be undone.")) {
      return;
    }
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/api/newsletter/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const data = await res.json().catch(() => ({ error: "Unknown error" }));
      if (res.ok) {
        setStatus("sent");
      } else {
        setError(typeof data.error === "string" ? data.error : "Send failed");
        setStatus("error");
      }
    } catch (err) {
      // A rejected fetch (offline, DNS failure, connection dropped) would
      // otherwise escape the handler and strand the button on "Sending…".
      setError(err instanceof Error ? err.message : "Network error");
      setStatus("error");
    }
  }

  if (status === "sent") return <Chip tone="outline">Sent</Chip>;

  return (
    <div className="flex shrink-0 flex-col items-end gap-2">
      <Button variant="primary" onClick={handleSend} disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send"}
      </Button>
      {status === "error" && (
        <p role="alert" className="tool-error max-w-[28ch] text-right">
          <ErrorText error={error} />
        </p>
      )}
    </div>
  );
}
