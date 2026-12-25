import type { Metadata } from "next";
import { NothingHere } from "../../components/site/NothingHere";

export const metadata: Metadata = { title: "Page not found" };

/** A project, post or issue that doesn't exist. */
export default function NotFound() {
  return <NothingHere />;
}
