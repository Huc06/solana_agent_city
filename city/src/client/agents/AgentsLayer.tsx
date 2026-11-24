import type { AgentId, AgentSnapshot } from "../../shared/types";
import { AgentAvatar } from "./AgentAvatar";

interface AgentsLayerProps {
  agents: AgentSnapshot[];
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  onSelectAgent: (agentId: AgentId) => void;
}

export function AgentsLayer({
  agents,
  agentsRef,
  onSelectAgent,
}: AgentsLayerProps) {
  return (
    <group>
      {agents.map((agent) => (
        <AgentAvatar
          key={agent.id}
          agentId={agent.id}
          initialSnapshot={agent}
          agentsRef={agentsRef}
          onSelectAgent={onSelectAgent}
        />
      ))}
    </group>
  );
}
