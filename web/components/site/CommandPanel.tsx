"use client";

import { useRouter } from "next/navigation";
import { CommandBar } from "@datacrusade1999/riso-tape/react";
import { commands } from "../../lib/site/commands";
import { setTheme } from "../../lib/site/theme";
import { ToolArt } from "../tools/ToolIcon";
import { PageArt } from "./PageArt";
import "./command.css";

/** riso-tape's command bar with the site's rows, each with its picture: a page
 * is a place in the harbour, a tool is the drawing on its card. */
export default function CommandPanel({
  open,
  onOpenChange,
  onToolPage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToolPage: boolean;
}) {
  const router = useRouter();
  const dark = document.documentElement.classList.contains("dark");

  return (
    <CommandBar
      className="site-command"
      label="Command bar"
      placeholder="Search pages and tools"
      emptyTitle="Nothing by that name"
      emptyBody="Try a page or a tool, such as Resume or DNS."
      open={open}
      onOpenChange={onOpenChange}
      items={commands({ onToolPage, dark }).map((command) => ({
        id: command.id,
        label: command.label,
        group: command.group,
        keywords: command.keywords,
        icon:
          "kind" in command ? (
            <ToolArt tool={command.id} kind={command.kind} />
          ) : (
            <PageArt page={command.id} />
          ),
        onSelect: () =>
          command.href ? router.push(command.href) : setTheme(dark ? "light" : "dark"),
      }))}
    />
  );
}
