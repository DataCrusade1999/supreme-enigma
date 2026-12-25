import type { Metadata } from "next";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { VpnDashboard } from "../../../components/vpn/VpnDashboard";
import { showsSampleData } from "../../../lib/vpn/sample";
import { toolMetadata } from "../../../lib/tool-metadata";

export const metadata: Metadata = toolMetadata("vpn");

// Owner only: the proxy checks vpn:manage before this renders.
export default function VpnPage() {
  return (
    <ToolFrame tool="vpn">
      <VpnDashboard sample={showsSampleData()} />
    </ToolFrame>
  );
}
