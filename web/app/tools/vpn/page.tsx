import { ToolFrame } from "../../../components/tools/ToolFrame";
import { VpnDashboard } from "../../../components/vpn/VpnDashboard";
import { showsSampleData } from "../../../lib/vpn/sample";

// Owner only: the proxy checks vpn:manage before this renders.
export default function VpnPage() {
  return (
    <ToolFrame tool="vpn">
      <VpnDashboard sample={showsSampleData()} />
    </ToolFrame>
  );
}
