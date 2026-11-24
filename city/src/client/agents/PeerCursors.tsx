import type { ClientPresenceState } from "../../shared/types";

interface PeerCursorsProps {
  clients: ClientPresenceState[];
  localClientId: string | null;
}

export function PeerCursors({ clients, localClientId }: PeerCursorsProps) {
  return (
    <group>
      {clients
        .filter((c) => c.clientId !== localClientId && c.cursorWorld !== null)
        .map((c) => {
          const pos = c.cursorWorld!;
          return (
            <group key={c.clientId} position={[pos.x, pos.y + 0.06, pos.z]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.45, 0.62, 24]} />
                <meshStandardMaterial
                  color={c.color}
                  emissive={c.color}
                  emissiveIntensity={0.85}
                  transparent
                  opacity={0.85}
                />
              </mesh>
              <mesh position={[0, 0.45, 0]}>
                <octahedronGeometry args={[0.2, 0]} />
                <meshStandardMaterial
                  color={c.color}
                  emissive={c.color}
                  emissiveIntensity={0.9}
                  roughness={0.25}
                />
              </mesh>
            </group>
          );
        })}
    </group>
  );
}
