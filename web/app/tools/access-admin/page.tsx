import type { Metadata } from "next";
import { AccessAdmin } from "../../../components/access/AccessAdmin";
import { ToolBanner } from "../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("access-admin");

// Owner only: the proxy checks access:manage before this renders.
export default function AccessAdminPage() {
  return (
    <ToolFrame tool="access-admin">
      <ToolBanner
        tool="access-admin"
        title="Access"
        lead="Approve people who signed in and wrote to access@ashutosh-pandey.com, and grant them the actions that cost money."
      />
      <AccessAdmin />
    </ToolFrame>
  );
}
