import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getTerrainHeight } from "../../shared/cityLayout";

const TERRAIN_SIZE = 280;
const SEGMENTS = 120;

export function Terrain() {
  const treeTrunksRef = useRef<THREE.InstancedMesh>(null);
  const treeCanopiesRef = useRef<THREE.InstancedMesh>(null);
  const rocksRef = useRef<THREE.InstancedMesh>(null);

  const terrainGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, SEGMENTS, SEGMENTS);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cityTurf = new THREE.Color("#73a86b");
    const meadowGreen = new THREE.Color("#659b5e");
    const uplandSage = new THREE.Color("#7a946b");
    const ridgeSlate = new THREE.Color("#7c8791");
    const shoreSand = new THREE.Color("#cfc6ae");
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const distCity = Math.max(Math.abs(x), Math.abs(z));
      if (distCity <= 50) {
        tmpColor.copy(cityTurf);
      } else if (y < -0.15) {
        const shoreT = Math.min(1, Math.abs(y + 0.15) / 1.1);
        tmpColor.copy(meadowGreen).lerp(shoreSand, shoreT);
      } else if (y > 6.5) {
        const rockT = Math.min(1, (y - 6.5) / 5.0);
        tmpColor.copy(uplandSage).lerp(ridgeSlate, rockT);
      } else {
        const hillT = Math.min(1, Math.max(0, (y - 0.2) / 5.5));
        tmpColor.copy(meadowGreen).lerp(uplandSage, hillT);
      }

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    return geom;
  }, []);

  const { treeTransforms, rockTransforms } = useMemo(() => {
    const trees: { x: number; y: number; z: number; scale: number; tint: string }[] = [];
    const rocks: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];

    const tints = ["#3f7d4c", "#4b8c55", "#366c44", "#55945d"];
    // Deterministic perimeter grove placement outside the city plateau
    for (let i = 0; i < 110; i++) {
      const angle = (i * 2.399963) % (Math.PI * 2);
      const radius = 58 + ((i * 19) % 52);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Leave the southern waterfront bay clear of trees
      if (z > 64 && Math.abs(x) < 48) continue;
      const y = getTerrainHeight(x, z);
      if (y < 0.1) continue;
      const scale = 0.85 + ((i * 7) % 10) * 0.045;
      trees.push({ x, y, z, scale, tint: tints[i % tints.length] });
    }

    for (let i = 0; i < 42; i++) {
      const angle = (i * 1.61803 + 0.4) * Math.PI * 2;
      const radius = 55 + ((i * 23) % 58);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = getTerrainHeight(x, z);
      const baseScale = 0.7 + ((i * 11) % 7) * 0.18;
      rocks.push({
        x,
        y: y + baseScale * 0.25,
        z,
        sx: baseScale * 1.25,
        sy: baseScale * 0.75,
        sz: baseScale,
        ry: (i * 1.3) % Math.PI,
      });
    }

    return { treeTransforms: trees, rockTransforms: rocks };
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (treeTrunksRef.current && treeCanopiesRef.current) {
      treeTransforms.forEach((t, idx) => {
        dummy.position.set(t.x, t.y + 0.95 * t.scale, t.z);
        dummy.rotation.set(0, idx * 0.7, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        treeTrunksRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(t.x, t.y + 2.75 * t.scale, t.z);
        dummy.scale.set(t.scale, t.scale * 1.15, t.scale);
        dummy.updateMatrix();
        treeCanopiesRef.current!.setMatrixAt(idx, dummy.matrix);
        treeCanopiesRef.current!.setColorAt(idx, color.set(t.tint));
      });
      treeTrunksRef.current.instanceMatrix.needsUpdate = true;
      treeCanopiesRef.current.instanceMatrix.needsUpdate = true;
      if (treeCanopiesRef.current.instanceColor) {
        treeCanopiesRef.current.instanceColor.needsUpdate = true;
      }
      treeTrunksRef.current.computeBoundingSphere();
      treeCanopiesRef.current.computeBoundingSphere();
    }

    if (rocksRef.current) {
      rockTransforms.forEach((r, idx) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0.12 * idx, r.ry, 0.08 * idx);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rocksRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      rocksRef.current.instanceMatrix.needsUpdate = true;
      rocksRef.current.computeBoundingSphere();
    }
  }, [treeTransforms, rockTransforms]);

  return (
    <group>
      {/* Continuous Heightfield Terrain */}
      <mesh geometry={terrainGeometry} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} metalness={0.02} />
      </mesh>

      {/* Southern Coastal Bay Water */}
      <mesh position={[0, -0.35, 95]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[280, 96]} />
        <meshStandardMaterial
          color="#3b8ea5"
          roughness={0.18}
          metalness={0.25}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Instanced Perimeter Trees */}
      <instancedMesh
        ref={treeTrunksRef}
        args={[undefined, undefined, treeTransforms.length]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.22, 0.34, 1.9, 7]} />
        <meshStandardMaterial color="#6b4f3a" roughness={0.9} />
      </instancedMesh>

      <instancedMesh
        ref={treeCanopiesRef}
        args={[undefined, undefined, treeTransforms.length]}
        castShadow
        receiveShadow
      >
        <coneGeometry args={[1.35, 3.1, 7]} />
        <meshStandardMaterial color="#ffffff" roughness={0.82} />
      </instancedMesh>

      {/* Instanced Highland Rocks */}
      <instancedMesh
        ref={rocksRef}
        args={[undefined, undefined, rockTransforms.length]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#7e8892" roughness={0.88} flatShading />
      </instancedMesh>
    </group>
  );
}
