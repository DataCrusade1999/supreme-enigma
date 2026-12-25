"use client";

import { useState } from "react";
import { useCommandHotkey } from "@datacrusade1999/riso-tape/react";

type Panel = typeof import("./CommandPanel").default;

/** The list of every page and tool that opens on Ctrl+K, ⌘K or "/". */
export function CommandBar({ onToolPage = false }: { onToolPage?: boolean }) {
  const [open, setOpen] = useState(false);
  const [Panel, setPanel] = useState<Panel | null>(null);

  useCommandHotkey(() => {
    setOpen(true);
    if (Panel) return;
    // Few visits open it, so its code is only loaded by the first Ctrl+K. Not
    // with next/dynamic: when that can't load (offline, or a tab older than the
    // last deployment), the error screen takes the place of the whole page.
    import("./CommandPanel").then(
      (loaded) => setPanel(() => loaded.default),
      () => setOpen(false),
    );
  });

  return Panel ? <Panel open={open} onOpenChange={setOpen} onToolPage={onToolPage} /> : null;
}
