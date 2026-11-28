import type { AgentAccessory, AgentId, DistrictId, Vec3 } from "./types";

export interface DistrictSpec {
  id: Exclude<DistrictId, "plaza">;
  name: string;
  subtitle: string;
  center: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  courtyardColor: string;
}

export interface WaypointNode {
  id: string;
  label: string;
  district: DistrictId;
  x: number;
  z: number;
  neighbors: string[];
}

export interface AgentProfile {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  accentColor: string;
  accessory: AgentAccessory;
  homeWaypoint: string;
  walkSpeed: number;
}

export interface RoadSegment {
  x: number;
  z: number;
  w: number;
  d: number;
  axis: "x" | "z";
}

export interface BuildingSpec {
  dx: number;
  dz: number;
  w: number;
  d: number;
  h: number;
  roofStyle: "spire" | "crown" | "sawtooth" | "terrace";
  seed: number;
}

export const PLAZA_RADIUS = 12.2;
export const PLAZA_ELEVATION = 0.34;
export const DISTRICT_PODIUM_ELEVATION = 0.16;
export const ROAD_ELEVATION = 0.04;

export const ROAD_SEGMENTS: RoadSegment[] = [
  // Cardinal boulevards
  { x: 0, z: 0, w: 5.2, d: 96, axis: "z" },
  { x: 0, z: 0, w: 96, d: 5.2, axis: "x" },
  // Inner loop framing the central plaza & 4 districts
  { x: -15, z: 0, w: 5.0, d: 96, axis: "z" },
  { x: 15, z: 0, w: 5.0, d: 96, axis: "z" },
  { x: 0, z: -15, w: 96, d: 5.0, axis: "x" },
  { x: 0, z: 15, w: 96, d: 5.0, axis: "x" },
  // Cross-park connector paths linking opposite districts
  { x: 0, z: -31, w: 30, d: 4.0, axis: "x" },
  { x: 0, z: 31, w: 30, d: 4.0, axis: "x" },
  { x: -31, z: 0, w: 4.0, d: 36, axis: "z" },
  { x: 31, z: 0, w: 4.0, d: 36, axis: "z" },
];

export const DISTRICT_BUILDINGS: Record<Exclude<DistrictId, "plaza">, BuildingSpec[]> = {
  validator: [
    { dx: -7.8, dz: -7.8, w: 7.4, d: 7.4, h: 16.5, roofStyle: "spire", seed: 11 },
    { dx: 7.8, dz: -7.8, w: 6.8, d: 7.2, h: 12.8, roofStyle: "crown", seed: 12 },
    { dx: -7.8, dz: 7.8, w: 7.2, d: 6.8, h: 11.2, roofStyle: "crown", seed: 13 },
    { dx: 7.8, dz: 7.8, w: 6.4, d: 6.4, h: 9.4, roofStyle: "spire", seed: 14 },
  ],
  defi: [
    { dx: 7.8, dz: -7.8, w: 7.4, d: 7.4, h: 17.8, roofStyle: "crown", seed: 21 },
    { dx: -7.8, dz: -7.8, w: 7.0, d: 6.6, h: 13.6, roofStyle: "crown", seed: 22 },
    { dx: 7.8, dz: 7.8, w: 6.8, d: 7.0, h: 11.8, roofStyle: "terrace", seed: 23 },
    { dx: -7.8, dz: 7.8, w: 6.2, d: 6.4, h: 8.8, roofStyle: "terrace", seed: 24 },
  ],
  foundry: [
    { dx: -7.8, dz: 7.8, w: 7.6, d: 7.2, h: 11.4, roofStyle: "sawtooth", seed: 31 },
    { dx: -7.8, dz: -7.8, w: 6.8, d: 7.0, h: 13.4, roofStyle: "spire", seed: 32 },
    { dx: 7.8, dz: 7.8, w: 7.2, d: 6.6, h: 9.2, roofStyle: "sawtooth", seed: 33 },
    { dx: 7.8, dz: -7.8, w: 6.4, d: 6.4, h: 8.2, roofStyle: "terrace", seed: 34 },
  ],
  commons: [
    { dx: 7.8, dz: 7.8, w: 7.4, d: 7.4, h: 12.2, roofStyle: "terrace", seed: 41 },
    { dx: -7.8, dz: 7.8, w: 6.8, d: 6.8, h: 9.6, roofStyle: "terrace", seed: 42 },
    { dx: 7.8, dz: -7.8, w: 7.0, d: 6.6, h: 10.8, roofStyle: "crown", seed: 43 },
    { dx: -7.8, dz: -7.8, w: 6.2, d: 6.4, h: 7.8, roofStyle: "terrace", seed: 44 },
  ],
};

export interface KioskLotSpec {
  id: string;
  buildingIndex: number;
  districtId: Exclude<DistrictId, "plaza">;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rentEstimate: string;
}

export const KIOSK_LOTS: KioskLotSpec[] = [
  {
    id: "kiosk:0",
    buildingIndex: 0,
    districtId: "validator",
    name: "North-West Avenue Pad",
    x: -7.6,
    z: -23.0,
    w: 4.4,
    d: 4.4,
    h: 3.1,
    rentEstimate: "0.01 USDC / day (devnet)",
  },
  {
    id: "kiosk:1",
    buildingIndex: 1,
    districtId: "defi",
    name: "North-East Avenue Pad",
    x: 7.6,
    z: -23.0,
    w: 4.4,
    d: 4.4,
    h: 3.1,
    rentEstimate: "0.01 USDC / day (devnet)",
  },
  {
    id: "kiosk:2",
    buildingIndex: 2,
    districtId: "foundry",
    name: "South-West Avenue Pad",
    x: -7.6,
    z: 23.0,
    w: 4.4,
    d: 4.4,
    h: 3.1,
    rentEstimate: "0.01 USDC / day (devnet)",
  },
  {
    id: "kiosk:3",
    buildingIndex: 3,
    districtId: "commons",
    name: "South-East Avenue Pad",
    x: 7.6,
    z: 23.0,
    w: 4.4,
    d: 4.4,
    h: 3.1,
    rentEstimate: "0.01 USDC / day (devnet)",
  },
];

export const DISTRICTS: DistrictSpec[] = [
  {
    id: "validator",
    name: "Validator Heights",
    subtitle: "Consensus & RPC Core",
    center: { x: -31, z: -31 },
    bounds: { minX: -44, maxX: -18, minZ: -44, maxZ: -18 },
    primaryColor: "#263449",
    secondaryColor: "#3c506b",
    accentColor: "#38bdf8",
    courtyardColor: "#cbd5e1",
  },
  {
    id: "defi",
    name: "DeFi Exchange",
    subtitle: "Liquidity & Orderbooks",
    center: { x: 31, z: -31 },
    bounds: { minX: 18, maxX: 44, minZ: -44, maxZ: -18 },
    primaryColor: "#d9d6ce",
    secondaryColor: "#475569",
    accentColor: "#f59e0b",
    courtyardColor: "#e2ded5",
  },
  {
    id: "foundry",
    name: "Builder Foundry",
    subtitle: "Programs & Tooling",
    center: { x: -31, z: 31 },
    bounds: { minX: -44, maxX: -18, minZ: 18, maxZ: 44 },
    primaryColor: "#3f3834",
    secondaryColor: "#8c4a2f",
    accentColor: "#14f195",
    courtyardColor: "#d6d0c7",
  },
  {
    id: "commons",
    name: "Lofi Quarter",
    subtitle: "Creator & Culture Commons",
    center: { x: 31, z: 31 },
    bounds: { minX: 18, maxX: 44, minZ: 18, maxZ: 44 },
    primaryColor: "#cdc4bc",
    secondaryColor: "#544c5c",
    accentColor: "#9945ff",
    courtyardColor: "#ded7cf",
  },
];

export const AGENT_PROFILES: AgentProfile[] = [
  {
    id: "one",
    name: "One",
    role: "Plaza Coordinator",
    color: "#14f195",
    accentColor: "#0c8f58",
    accessory: "crown",
    homeWaypoint: "plaza_south",
    walkSpeed: 4.1,
  },
  {
    id: "researcher",
    name: "Researcher",
    role: "Validator Analyst",
    color: "#38bdf8",
    accentColor: "#0369a1",
    accessory: "antenna",
    homeWaypoint: "val_courtyard",
    walkSpeed: 3.7,
  },
  {
    id: "builder",
    name: "Builder",
    role: "Protocol Engineer",
    color: "#f59e0b",
    accentColor: "#b45309",
    accessory: "hardhat",
    homeWaypoint: "foundry_courtyard",
    walkSpeed: 4.3,
  },
  {
    id: "lofi",
    name: "Lofi",
    role: "Culture Architect",
    color: "#9945ff",
    accentColor: "#6d28d9",
    accessory: "headphones",
    homeWaypoint: "commons_courtyard",
    walkSpeed: 3.5,
  },
  {
    id: "nova",
    name: "Nova",
    role: "Plaza Party DJ",
    color: "#fb7185",
    accentColor: "#be123c",
    accessory: "partyhat",
    homeWaypoint: "plaza_north",
    walkSpeed: 4.0,
  },
  {
    id: "pixel",
    name: "Pixel",
    role: "Arcade Curator",
    color: "#22d3ee",
    accentColor: "#0e7490",
    accessory: "sunglasses",
    homeWaypoint: "defi_courtyard",
    walkSpeed: 3.9,
  },
  {
    id: "spark",
    name: "Spark",
    role: "Route Sprinter",
    color: "#facc15",
    accentColor: "#a16207",
    accessory: "propeller",
    homeWaypoint: "loop_e",
    walkSpeed: 4.7,
  },
  {
    id: "mochi",
    name: "Mochi",
    role: "City Vibe Host",
    color: "#f472b6",
    accentColor: "#be185d",
    accessory: "kitty",
    homeWaypoint: "plaza_west",
    walkSpeed: 3.6,
  },
];

export const CITY_WAYPOINTS: Record<string, WaypointNode> = {
  plaza_north: {
    id: "plaza_north",
    label: "Central Plaza (North)",
    district: "plaza",
    x: 0,
    z: -6.2,
    neighbors: ["plaza_east", "plaza_west", "loop_n"],
  },
  plaza_east: {
    id: "plaza_east",
    label: "Central Plaza (East)",
    district: "plaza",
    x: 6.2,
    z: 0,
    neighbors: ["plaza_north", "plaza_south", "loop_e"],
  },
  plaza_south: {
    id: "plaza_south",
    label: "Central Plaza (South)",
    district: "plaza",
    x: 0,
    z: 6.2,
    neighbors: ["plaza_east", "plaza_west", "loop_s"],
  },
  plaza_west: {
    id: "plaza_west",
    label: "Central Plaza (West)",
    district: "plaza",
    x: -6.2,
    z: 0,
    neighbors: ["plaza_north", "plaza_south", "loop_w"],
  },

  loop_n: {
    id: "loop_n",
    label: "North Promenade",
    district: "plaza",
    x: 0,
    z: -15,
    neighbors: ["plaza_north", "loop_nw", "loop_ne", "north_ave"],
  },
  loop_e: {
    id: "loop_e",
    label: "East Promenade",
    district: "plaza",
    x: 15,
    z: 0,
    neighbors: ["plaza_east", "loop_ne", "loop_se", "east_ave"],
  },
  loop_s: {
    id: "loop_s",
    label: "South Promenade",
    district: "plaza",
    x: 0,
    z: 15,
    neighbors: ["plaza_south", "loop_se", "loop_sw", "south_ave"],
  },
  loop_w: {
    id: "loop_w",
    label: "West Promenade",
    district: "plaza",
    x: -15,
    z: 0,
    neighbors: ["plaza_west", "loop_sw", "loop_nw", "west_ave"],
  },

  loop_nw: {
    id: "loop_nw",
    label: "Validator Junction",
    district: "validator",
    x: -15,
    z: -15,
    neighbors: ["loop_n", "loop_w", "val_gate"],
  },
  loop_ne: {
    id: "loop_ne",
    label: "DeFi Junction",
    district: "defi",
    x: 15,
    z: -15,
    neighbors: ["loop_n", "loop_e", "defi_gate"],
  },
  loop_sw: {
    id: "loop_sw",
    label: "Foundry Junction",
    district: "foundry",
    x: -15,
    z: 15,
    neighbors: ["loop_w", "loop_s", "foundry_gate"],
  },
  loop_se: {
    id: "loop_se",
    label: "Commons Junction",
    district: "commons",
    x: 15,
    z: 15,
    neighbors: ["loop_e", "loop_s", "commons_gate"],
  },

  north_ave: {
    id: "north_ave",
    label: "North Boulevard",
    district: "plaza",
    x: 0,
    z: -31,
    neighbors: ["loop_n", "val_gate", "defi_gate"],
  },
  south_ave: {
    id: "south_ave",
    label: "South Boulevard",
    district: "plaza",
    x: 0,
    z: 31,
    neighbors: ["loop_s", "foundry_gate", "commons_gate"],
  },
  west_ave: {
    id: "west_ave",
    label: "West Boulevard",
    district: "plaza",
    x: -31,
    z: 0,
    neighbors: ["loop_w", "val_courtyard", "foundry_courtyard"],
  },
  east_ave: {
    id: "east_ave",
    label: "East Boulevard",
    district: "plaza",
    x: 31,
    z: 0,
    neighbors: ["loop_e", "defi_courtyard", "commons_courtyard"],
  },

  val_gate: {
    id: "val_gate",
    label: "Validator Avenue",
    district: "validator",
    x: -15,
    z: -31,
    neighbors: ["loop_nw", "north_ave", "val_courtyard"],
  },
  val_courtyard: {
    id: "val_courtyard",
    label: "Validator Courtyard",
    district: "validator",
    x: -31,
    z: -31,
    neighbors: ["val_gate", "west_ave"],
  },

  defi_gate: {
    id: "defi_gate",
    label: "Exchange Avenue",
    district: "defi",
    x: 15,
    z: -31,
    neighbors: ["loop_ne", "north_ave", "defi_courtyard"],
  },
  defi_courtyard: {
    id: "defi_courtyard",
    label: "DeFi Courtyard",
    district: "defi",
    x: 31,
    z: -31,
    neighbors: ["defi_gate", "east_ave"],
  },

  foundry_gate: {
    id: "foundry_gate",
    label: "Foundry Avenue",
    district: "foundry",
    x: -15,
    z: 31,
    neighbors: ["loop_sw", "south_ave", "foundry_courtyard"],
  },
  foundry_courtyard: {
    id: "foundry_courtyard",
    label: "Builder Courtyard",
    district: "foundry",
    x: -31,
    z: 31,
    neighbors: ["foundry_gate", "west_ave"],
  },

  commons_gate: {
    id: "commons_gate",
    label: "Lofi Avenue",
    district: "commons",
    x: 15,
    z: 31,
    neighbors: ["loop_se", "south_ave", "commons_courtyard"],
  },
  commons_courtyard: {
    id: "commons_courtyard",
    label: "Lofi Courtyard",
    district: "commons",
    x: 31,
    z: 31,
    neighbors: ["commons_gate", "east_ave"],
  },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain heightfield shared by server and client.
 * Keeps the central city plateau smoothly leveled around y = 0,
 * rising into rolling green/slate ridges around the perimeter and dipping to a southern bay.
 */
export function getTerrainHeight(x: number, z: number): number {
  const plateauEdge = Math.max(Math.abs(x), Math.abs(z));
  const hillMask = smoothstep(51, 78, plateauEdge);
  if (hillMask <= 0) {
    return 0;
  }

  const ridgeA = Math.sin(x * 0.045) * Math.cos(z * 0.042) * 5.2;
  const ridgeB = Math.sin((x + z) * 0.028 + 1.1) * 3.4;
  const detail = Math.cos(x * 0.11 - z * 0.09) * 1.1;

  // Gently elevate northern/western/eastern hills, dip slightly toward the southern bay
  const northBias = smoothstep(-20, 75, -z) * 4.5;
  const southBayDip = smoothstep(56, 95, z) * -3.2;

  const rawHill = Math.max(-1.6, 2.6 + ridgeA + ridgeB + detail + northBias + southBayDip);
  return rawHill * hillMask;
}

/**
 * Walkable surface elevation used by agents so their feet sit flush on
 * the Central Plaza, district courtyards, and paved avenues.
 */
export function getWalkableSurfaceHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter <= 11.4) {
    return PLAZA_ELEVATION;
  }
  if (distFromCenter <= 12.6) {
    const t = smoothstep(12.6, 11.4, distFromCenter);
    return ROAD_ELEVATION + (PLAZA_ELEVATION - ROAD_ELEVATION) * t;
  }

  for (const d of DISTRICTS) {
    if (
      x >= d.bounds.minX &&
      x <= d.bounds.maxX &&
      z >= d.bounds.minZ &&
      z <= d.bounds.maxZ
    ) {
      return DISTRICT_PODIUM_ELEVATION;
    }
  }

  if (Math.abs(x) <= 50 && Math.abs(z) <= 50) {
    return ROAD_ELEVATION;
  }

  return getTerrainHeight(x, z);
}

export function getDistrictAt(x: number, z: number): DistrictId {
  if (Math.hypot(x, z) <= 13.5) {
    return "plaza";
  }
  for (const d of DISTRICTS) {
    if (
      x >= d.bounds.minX - 2 &&
      x <= d.bounds.maxX + 2 &&
      z >= d.bounds.minZ - 2 &&
      z <= d.bounds.maxZ + 2
    ) {
      return d.id;
    }
  }
  return "plaza";
}

export function getDistrictLabel(district: DistrictId): string {
  if (district === "plaza") return "Central Plaza";
  return DISTRICTS.find((d) => d.id === district)?.name ?? "Central Plaza";
}

export const CAMERA_PRESETS: Record<
  "overview" | "plaza" | DistrictId,
  { position: Vec3; target: Vec3; label: string }
> = {
  overview: {
    label: "City Overview",
    position: { x: 56, y: 40, z: 62 },
    target: { x: 0, y: 2, z: 0 },
  },
  plaza: {
    label: "Central Plaza",
    position: { x: 18, y: 14, z: 22 },
    target: { x: 0, y: 1.8, z: 0 },
  },
  validator: {
    label: "Validator Heights",
    position: { x: -8, y: 20, z: -8 },
    target: { x: -31, y: 4, z: -31 },
  },
  defi: {
    label: "DeFi Exchange",
    position: { x: 8, y: 20, z: -8 },
    target: { x: 31, y: 4, z: -31 },
  },
  foundry: {
    label: "Builder Foundry",
    position: { x: -8, y: 20, z: 52 },
    target: { x: -31, y: 3.5, z: 31 },
  },
  commons: {
    label: "Lofi Quarter",
    position: { x: 52, y: 18, z: 52 },
    target: { x: 31, y: 3.5, z: 31 },
  },
};
