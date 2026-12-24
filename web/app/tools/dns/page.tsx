import { DnsDashboard } from "../../../components/dns/DnsDashboard";
import { ToolFrame } from "../../../components/tools/ToolFrame";

// Owner only: the proxy checks vpn:manage before this renders.
export default function DnsPage() {
  return (
    <ToolFrame tool="dns">
      <DnsDashboard />
    </ToolFrame>
  );
}
