import type { Metadata } from "next";
import { DnsDashboard } from "../../../components/dns/DnsDashboard";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { showsSampleData } from "../../../lib/vpn/sample";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("dns");

// Owner only: the proxy checks vpn:manage before this renders.
export default function DnsPage() {
  return (
    <ToolFrame tool="dns">
      <DnsDashboard sample={showsSampleData()} />
    </ToolFrame>
  );
}
