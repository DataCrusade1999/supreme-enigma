import type { ReactNode } from "react";
import { Title } from "@datacrusade1999/riso-tape/react";
import { ToolFrame } from "./ToolFrame";
import { ToolScene } from "./ToolScene";
import { artStyle } from "./art";

/** Ajar before signing in, shut after a sign-in that failed, on its chain while
 * access is waiting for an answer, locked when access is refused. */
export type DoorState = "ajar" | "shut" | "chain" | "locked";

export function Door({ state }: { state: DoorState }) {
  return (
    <>
      {state === "ajar" || state === "chain" ? (
        <div aria-hidden="true" data-door={state} className="tool-light" />
      ) : null}
      {/* Drawn on the page itself, which is light in both modes. */}
      <div
        aria-hidden="true"
        data-door={state}
        className="tool-still tool-door"
        style={artStyle(`door-${state}`, "day")}
      >
        <ToolScene view={{ door: state }} byDay />
      </div>
    </>
  );
}

/** A page at the door to the tools: words on one side, the door on the other. */
export function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ToolFrame bare>
      <div className="tool-gate">
        <div className="tool-gate-words">
          <Title size="heading" plain className="site-title">
            {title}
          </Title>
          {children}
        </div>
      </div>
    </ToolFrame>
  );
}
