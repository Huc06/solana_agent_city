export type AgentId =
  | "one"
  | "researcher"
  | "builder"
  | "lofi"
  | "nova"
  | "pixel"
  | "spark"
  | "mochi";

export type AgentMotionState = "idle" | "working" | "walking" | "dancing";

export type AgentAccessory =
  | "crown"
  | "antenna"
  | "hardhat"
  | "headphones"
  | "partyhat"
  | "sunglasses"
  | "propeller"
  | "kitty";

export type DistrictId = "plaza" | "validator" | "defi" | "foundry" | "commons";

export type WeatherState = "clear" | "rain" | "snow";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AgentActionEntry {
  label: string;
  state: AgentMotionState;
  district: DistrictId;
  timestamp: number;
}

export interface AgentSnapshot {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  accentColor: string;
  accessory: AgentAccessory;
  district: DistrictId;
  position: Vec3;
  yaw: number;
  state: AgentMotionState;
  targetLabel: string;
  speed: number;
  currentAction: string;
  lastAction: string;
  lastActionAt: number;
  recentActions: AgentActionEntry[];
  originLabel: string | null;
  distanceRemaining: number;
}

export type ActivityCategory = "arrival" | "task" | "weather";

export interface GlobalActivityEvent {
  id: string;
  agentId?: AgentId;
  agentName?: string;
  agentColor?: string;
  category: ActivityCategory;
  message: string;
  district?: DistrictId;
  timestamp: number;
}

export type BuildingEffectKind = "glitch" | "dismantle";

export type PropertyKind = "tower" | "kiosk";

export interface ServiceOffering {
  id: string;
  name: string;
  description: string;
  priceLabel: string;
  effect: BuildingEffectKind;
}

export interface PropertyTenant {
  projectName: string;
  tagline: string;
  brandColor: string;
  billboardImageUrl?: string;
  agentId?: AgentId;
  services: ServiceOffering[];
  leasedAt: number;
}

export interface CityProperty {
  id: string;
  kind: PropertyKind;
  districtId: Exclude<DistrictId, "plaza">;
  buildingIndex: number;
  name: string;
  tierLabel: string;
  rentEstimate: string;
  /** Plot id on the Stoafront program (devnet). Stable: assigned in creation order, from 1. */
  plotId: number;
  position: { x: number; z: number };
  size: { w: number; d: number; h: number };
  tenant: PropertyTenant | null;
}

export interface BuildingImpactEvent {
  id: string;
  propertyId: string;
  districtId: Exclude<DistrictId, "plaza">;
  buildingIndex: number;
  effect: BuildingEffectKind;
  agentId: AgentId;
  agentName: string;
  accentColor: string;
  summary: string;
  triggeredAt: number;
  durationMs: number;
}

export interface ClientPresenceState {
  clientId: string;
  color: string;
  cameraPosition: Vec3;
  cameraTarget: Vec3;
  cursorWorld: Vec3 | null;
  updatedAt: number;
}

export interface ConfettiBurstEvent {
  id: string;
  origin: Vec3;
  accentColor: string;
  triggeredAt: number;
}

export type ServerMessage =
  | {
      type: "world:init";
      clientId: string;
      serverTime: number;
      agents: AgentSnapshot[];
      clients: ClientPresenceState[];
      weather: WeatherState;
      timeOfDay: number;
      partyMode: boolean;
      activityFeed: GlobalActivityEvent[];
      properties: CityProperty[];
    }
  | {
      type: "agents:update";
      serverTime: number;
      agents: AgentSnapshot[];
      timeOfDay: number;
    }
  | {
      type: "clients:update";
      serverTime: number;
      clients: ClientPresenceState[];
    }
  | {
      type: "weather:update";
      serverTime: number;
      weather: WeatherState;
    }
  | {
      type: "party:update";
      serverTime: number;
      partyMode: boolean;
    }
  | {
      type: "confetti:burst";
      serverTime: number;
      burst: ConfettiBurstEvent;
    }
  | {
      type: "activity:new";
      serverTime: number;
      event: GlobalActivityEvent;
    }
  | {
      type: "building:impact";
      serverTime: number;
      impact: BuildingImpactEvent;
    }
  | {
      type: "properties:update";
      serverTime: number;
      properties: CityProperty[];
    }
  | {
      type: "property:owner";
      propertyId: string;
      ownerToken: string;
    };

export type ClientMessage =
  | {
      type: "client:state";
      cameraPosition: Vec3;
      cameraTarget: Vec3;
      cursorWorld: Vec3 | null;
    }
  | {
      type: "weather:set";
      weather: WeatherState;
    }
  | {
      type: "time:set";
      timeOfDay: number;
    }
  | {
      type: "party:set";
      partyMode: boolean;
    }
  | {
      type: "confetti:trigger";
      origin?: Vec3;
    }
  | {
      type: "property:lease";
      propertyId: string;
      projectName: string;
      tagline: string;
      brandColor: string;
      serviceName: string;
      serviceDescription: string;
      billboardImageUrl?: string;
    }
  | {
      type: "property:vacate";
      propertyId: string;
      ownerToken: string;
    }
  | {
      type: "property:invoke_service";
      propertyId: string;
      serviceId: string;
    };
