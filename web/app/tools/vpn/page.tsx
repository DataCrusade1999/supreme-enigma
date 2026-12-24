import { ToolFrame } from "../../../components/tools/ToolFrame";
import { VpnDashboard } from "../../../components/vpn/VpnDashboard";

// Owner only: the proxy checks vpn:manage before this renders.
export default function VpnPage() {
  return (
    <ToolFrame tool="vpn">
      <VpnDashboard />
    </ToolFrame>
  );
}
