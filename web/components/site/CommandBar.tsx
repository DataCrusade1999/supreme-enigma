"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useCommandHotkey } from "@datacrusade1999/riso-tape/react";

// Few visits open it, so its code is only loaded by the first Ctrl+K.
const CommandPanel = dynamic(() => import("./CommandPanel"), { ssr: false });

/** The list of every page and tool that opens on Ctrl+K, ⌘K or "/". */
export function CommandBar({ onToolPage = false }: { onToolPage?: boolean }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);

  useCommandHotkey(() => {
    setWanted(true);
    setOpen(true);
  });

  return wanted ? <CommandPanel open={open} onOpenChange={setOpen} onToolPage={onToolPage} /> : null;
}
