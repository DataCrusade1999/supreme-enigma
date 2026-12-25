import type { Metadata } from "next";
import { TOOLS, type ToolId } from "./route-gate";

/** A tool's page title and description, from the list the hub shows. */
export function toolMetadata(id: ToolId): Metadata {
  const { name, blurb } = TOOLS.find((tool) => tool.id === id)!;
  return { title: name, description: blurb };
}
