import type { Metadata } from "next";
import { toolMetadata } from "../../../lib/tool-metadata";

// The page is a client component, which can't export metadata.
export const metadata: Metadata = toolMetadata("resume-admin");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
