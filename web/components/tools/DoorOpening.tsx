"use client";

import { usePathname } from "next/navigation";
import { toolNameFor } from "../../lib/route-gate";
import { artStyle } from "./art";
import "./tools.css";

/**
 * The door opening over the first tool page after signing in. Shown only when
 * the script in <head> has marked <html>; the page is already there under it.
 */
export function DoorOpening() {
  const name = toolNameFor(usePathname() ?? "") ?? "your tools";
  return (
    <div
      aria-hidden="true"
      className="tool-arrival"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) delete document.documentElement.dataset.arrived;
      }}
    >
      <div className="tool-light" />
      <div className="tool-still" style={artStyle("door-open", "day")} />
      <p>Signed in, opening {name}</p>
    </div>
  );
}
