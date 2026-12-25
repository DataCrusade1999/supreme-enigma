import type { Metadata } from "next";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("keystatic");

export default function Page() {
  return null;
}
