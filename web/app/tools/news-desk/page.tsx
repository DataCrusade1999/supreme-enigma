import type { Metadata } from "next";
import { ToastProvider } from "@datacrusade1999/riso-tape/react";
import { NewsDesk } from "../../../components/news-desk/NewsDesk";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { isStorageConfigured, readSnapshot } from "@/lib/news-desk/store";
import type { Snapshot } from "@/lib/news-desk/types";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("news-desk");

export const dynamic = "force-dynamic";

export default async function NewsDeskPage() {
  let initial: Snapshot | null = null;
  let problem: string | null = null;

  if (!isStorageConfigured()) {
    problem = "Storage is not configured here (S3_BUCKET_NAME is unset), so nothing can be saved.";
  } else {
    try {
      initial = await readSnapshot();
    } catch (err) {
      // Logged, because an IAM change is otherwise indistinguishable from a
      // corrupt file on the page. A corrupt file is repaired by the next Refresh.
      console.error("news-desk: could not read the snapshot", err);
      problem = "Could not read the saved headlines. Refresh to try again.";
    }
  }

  return (
    <ToastProvider>
      <ToolFrame tool="news-desk">
        <NewsDesk initial={initial} problem={problem} nowIso={new Date().toISOString()} />
      </ToolFrame>
    </ToastProvider>
  );
}
