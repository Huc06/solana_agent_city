import crypto from "node:crypto";
import type http from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import {
  AGENT_PROFILES,
  CITY_WAYPOINTS,
  DISTRICTS,
  DISTRICT_BUILDINGS,
  KIOSK_LOTS,
  getDistrictAt,
  getDistrictLabel,
  getWalkableSurfaceHeight,
} from "../shared/cityLayout";
import type {
  ActivityCategory,
  AgentActionEntry,
  AgentId,
  AgentMotionState,
  AgentSnapshot,
  BuildingEffectKind,
  BuildingImpactEvent,
  CityProperty,
  ClientMessage,
  ClientPresenceState,
  ConfettiBurstEvent,
  DistrictId,
  GlobalActivityEvent,
  PropertyTenant,
  ServerMessage,
  Vec3,
  WeatherState,
} from "../shared/types";

interface AgentRuntime extends AgentSnapshot {
  currentWaypointId: string;
  prevWaypointId: string | null;
  targetWaypointId: string | null;
  idleRemainingSec: number;
}

interface ClientRuntime extends ClientPresenceState {
  socket: WebSocket;
}

const TICK_RATE_HZ = 20;
const TICK_INTERVAL_MS = 1000 / TICK_RATE_HZ;
const CLIENT_BROADCAST_MIN_MS = 80;
const MAX_RECENT_ACTIONS = 3;
const MAX_GLOBAL_ACTIVITY_EVENTS = 18;
const WEATHER_CYCLE: WeatherState[] = ["clear", "rain", "snow"];
const WEATHER_PHASE_DURATION_SEC = 24;
const DAY_CYCLE_HOURS_PER_SEC = 0.25; // Full 24h cycle every 96s

const CLIENT_COLORS = [
  "#14f195",
  "#38bdf8",
  "#f59e0b",
  "#9945ff",
  "#ec4899",
  "#22d3ee",
];

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function parseVec3(raw: unknown, fallback: Vec3): Vec3 {
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;
  return {
    x: clampFinite(obj.x, -250, 250, fallback.x),
    y: clampFinite(obj.y, -50, 250, fallback.y),
    z: clampFinite(obj.z, -250, 250, fallback.z),
  };
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

function describeIdleAction(
  agentId: AgentId,
  waypointLabel: string,
  district: AgentSnapshot["district"],
): string {
  switch (agentId) {
    case "one":
      if (district === "plaza") return `Coordinating foot traffic at ${waypointLabel}`;
      if (district === "defi") return `Checking liquidity signage at ${waypointLabel}`;
      return `Reviewing civic flow at ${waypointLabel}`;
    case "researcher":
      if (district === "validator") return `Auditing RPC slot latency at ${waypointLabel}`;
      if (district === "defi") return `Sampling orderbook depth near ${waypointLabel}`;
      return `Benchmarking telemetry at ${waypointLabel}`;
    case "builder":
      if (district === "foundry") return `Inspecting Anchor deployments at ${waypointLabel}`;
      if (district === "validator") return `Verifying node upgrades at ${waypointLabel}`;
      return `Testing tooling throughput at ${waypointLabel}`;
    case "lofi":
      if (district === "commons") return `Curating soundscapes at ${waypointLabel}`;
      if (district === "plaza") return `Hosting plaza listening session at ${waypointLabel}`;
      return `Sketching street installations at ${waypointLabel}`;
    case "nova":
      return `Spinning festival beats near ${waypointLabel}`;
    case "pixel":
      return `Projecting holographic arcade art at ${waypointLabel}`;
    case "spark":
      return `Clocking express avenue routes at ${waypointLabel}`;
    case "mochi":
      return `Greeting city visitors around ${waypointLabel}`;
  }
}

function describeDanceAction(agentId: AgentId, waypointLabel: string): string {
  switch (agentId) {
    case "nova":
      return `Dropping a disco party mix at ${waypointLabel}`;
    case "lofi":
      return `Head-bopping to synth grooves at ${waypointLabel}`;
    case "mochi":
      return `Cheering & waving glowsticks at ${waypointLabel}`;
    case "spark":
      return `Spinning high-speed dance circles at ${waypointLabel}`;
    default:
      return `Dancing to the plaza festival beat at ${waypointLabel}`;
  }
}

function describeCompletedTaskNotification(
  agent: AgentSnapshot,
  waypointLabel: string,
  seq: number,
): string {
  const districtLabel = getDistrictLabel(agent.district);
  switch (agent.id) {
    case "one":
      if (agent.district === "plaza") {
        return seq % 2 === 0
          ? "One synchronized Central Plaza traffic routing"
          : `One balanced pedestrian flow at ${waypointLabel}`;
      }
      return `One verified civic telemetry in ${districtLabel}`;
    case "researcher":
      if (agent.district === "validator") {
        return seq % 2 === 0
          ? "Researcher completed a validator slot latency audit"
          : `Researcher verified RPC quorum health at ${waypointLabel}`;
      }
      if (agent.district === "defi") {
        return "Researcher sampled DeFi Exchange orderbook depth";
      }
      return `Researcher published benchmark notes from ${districtLabel}`;
    case "builder":
      if (agent.district === "defi") {
        return "Builder just completed a swap simulation in DeFi Exchange";
      }
      if (agent.district === "foundry") {
        return seq % 2 === 0
          ? "Builder deployed an Anchor program check in Builder Foundry"
          : `Builder benchmarked compute units at ${waypointLabel}`;
      }
      return `Builder ran protocol tooling diagnostics in ${districtLabel}`;
    case "lofi":
      if (agent.district === "commons") {
        return seq % 2 === 0
          ? "Lofi published a fresh ambient loop in Lofi Quarter"
          : `Lofi curated commons installations at ${waypointLabel}`;
      }
      if (agent.district === "plaza") {
        return "Lofi wrapped an open-air Plaza listening session";
      }
      return `Lofi sketched street soundscapes in ${districtLabel}`;
    case "nova":
      return `Nova kicked up festival energy in ${districtLabel}`;
    case "pixel":
      return `Pixel refreshed holographic art displays in ${districtLabel}`;
    case "spark":
      return `Spark cleared an express sprint loop through ${districtLabel}`;
    case "mochi":
      return `Mochi welcomed new visitors around ${districtLabel}`;
  }
}

export class CitySyncServer {
  private wss: WebSocketServer;
  private agents: Map<AgentId, AgentRuntime> = new Map();
  private clients: Map<string, ClientRuntime> = new Map();
  private properties: Map<string, CityProperty> = new Map();
  // propertyId -> sha256 of the owner token issued at lease. The raw token is
  // sent only to the client that leased the storefront and is never stored.
  private ownerTokenHashes: Map<string, string> = new Map();
  private billboardImages: Map<string, { buffer: Buffer; mimeType: string }> = new Map();
  private billboardSeq = 0;
  private activityFeed: GlobalActivityEvent[] = [];
  private activitySeq = 0;
  private impactSeq = 0;
  private confettiSeq = 0;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = Date.now();
  private lastClientBroadcastAt = 0;
  private pendingClientBroadcast = false;
  private clientColorSeq = 0;
  private weather: WeatherState = "clear";
  private weatherElapsedSec = 0;
  private timeOfDay = 10.5;
  private partyMode = false;

  constructor() {
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
    this.initAgents();
    this.initProperties();
    this.startLoop();
  }

  private initProperties(): void {
    const now = Date.now();
    // Former demo tenants (named after real projects) are no longer used.
    const _unusedSeededTenants: Record<string, PropertyTenant> = {
      "validator:0": {
        projectName: "Helius Pulse",
        tagline: "Low-latency RPC & validator slot telemetry",
        brandColor: "#38bdf8",
        agentId: "researcher",
        leasedAt: now - 3600_000,
        services: [
          {
            id: "rpc-audit",
            name: "Slot Health Audit",
            description: "Inspect live validator skip rate & RPC latency across clusters.",
            priceLabel: "0.02 SOL",
            effect: "glitch",
          },
          {
            id: "priority-stake",
            name: "Priority Stake Route",
            description: "Optimize stake delegation weights toward top uptime nodes.",
            priceLabel: "Free Demo",
            effect: "dismantle",
          },
        ],
      },
      "defi:0": {
        projectName: "Jupiter Desk",
        tagline: "Best-route swap execution & liquidity guard",
        brandColor: "#f59e0b",
        agentId: "builder",
        leasedAt: now - 2800_000,
        services: [
          {
            id: "swap-sim",
            name: "Simulate Optimal Swap",
            description: "Route SOL/USDC across deep liquidity pools with zero MEV leak.",
            priceLabel: "0.01 SOL",
            effect: "dismantle",
          },
          {
            id: "slippage-scan",
            name: "Orderbook Depth Scan",
            description: "Snapshot real-time slippage bounds before execution.",
            priceLabel: "Free Demo",
            effect: "glitch",
          },
        ],
      },
      "foundry:0": {
        projectName: "Anchor Forge AI",
        tagline: "Automated Solana program builds & IDL checks",
        brandColor: "#14f195",
        agentId: "builder",
        leasedAt: now - 2100_000,
        services: [
          {
            id: "idl-deploy",
            name: "Verify IDL & Deploy",
            description: "Run deterministic program verification & upgrade check.",
            priceLabel: "0.05 SOL",
            effect: "dismantle",
          },
          {
            id: "cu-profile",
            name: "Compute Unit Profiler",
            description: "Benchmark instruction CU footprint on devnet.",
            priceLabel: "Free Demo",
            effect: "glitch",
          },
        ],
      },
      "commons:0": {
        projectName: "SolBeats Studio",
        tagline: "Generative spatial soundtracks & creator passes",
        brandColor: "#9945ff",
        agentId: "lofi",
        leasedAt: now - 1500_000,
        services: [
          {
            id: "mint-pass",
            name: "Issue Listening Pass",
            description: "Generate an on-chain studio pass for Lofi Quarter sessions.",
            priceLabel: "0.01 SOL",
            effect: "glitch",
          },
          {
            id: "stage-drop",
            name: "Launch Rooftop Set",
            description: "Activate terrace acoustic broadcast across Central Plaza.",
            priceLabel: "Free Demo",
            effect: "dismantle",
          },
        ],
      },
      "kiosk:1": {
        projectName: "Bonk Express",
        tagline: "Instant micro-rewards & community booth",
        brandColor: "#fb923c",
        agentId: "one",
        leasedAt: now - 900_000,
        services: [
          {
            id: "claim-drop",
            name: "Run Community Check-in",
            description: "Verify plaza visitor badge & dispatch reward ping.",
            priceLabel: "Free Demo",
            effect: "dismantle",
          },
        ],
      },
    };

    const towerNames = ["Alpha Tower", "Plaza Corner", "North Wing", "Annex"];
    DISTRICTS.forEach((district) => {
      const specs = DISTRICT_BUILDINGS[district.id];
      specs.forEach((b, idx) => {
        const id = `${district.id}:${idx}`;
        const isPrimary = idx === 0;
        this.properties.set(id, {
          id,
          kind: "tower",
          districtId: district.id,
          buildingIndex: idx,
          name: `${district.name} · ${towerNames[idx] ?? `Unit ${idx + 1}`}`,
          tierLabel: isPrimary ? "Prime Anchor Tower" : "District Tower",
          rentEstimate: "0.01 USDC / day (devnet)",
          plotId: this.properties.size + 1,
          position: {
            x: district.center.x + b.dx,
            z: district.center.z + b.dz,
          },
          size: { w: b.w, d: b.d, h: b.h },
          // No seeded tenants: a plot shows a tenant only when it is leased on chain.
          tenant: null,
        });
      });
    });

    KIOSK_LOTS.forEach((lot) => {
      this.properties.set(lot.id, {
        id: lot.id,
        kind: "kiosk",
        districtId: lot.districtId,
        buildingIndex: lot.buildingIndex,
        name: lot.name,
        tierLabel: "Boulevard Kiosk Pad",
        rentEstimate: lot.rentEstimate,
        plotId: this.properties.size + 1,
        position: { x: lot.x, z: lot.z },
        size: { w: lot.w, d: lot.d, h: lot.h },
        tenant: null,
      });
    });
  }

  public getPropertySnapshots(): CityProperty[] {
    return Array.from(this.properties.values()).map((prop) => ({
      ...prop,
      position: { ...prop.position },
      size: { ...prop.size },
      tenant: prop.tenant
        ? {
            ...prop.tenant,
            services: prop.tenant.services.map((s) => ({ ...s })),
          }
        : null,
    }));
  }

  /** True when `token` is the owner token issued for this leased storefront. */
  public verifyOwner(propertyId: string, token: string): boolean {
    const expected = this.ownerTokenHashes.get(propertyId);
    if (!expected || !token) return false;
    const actual = crypto.createHash("sha256").update(token).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(actual, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  public getProperty(propertyId: string): CityProperty | undefined {
    return this.properties.get(propertyId);
  }

  public storeBillboardImage(buffer: Buffer, mimeType: string): string {
    this.billboardSeq += 1;
    const ext = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "png";
    const imageId = `bb-${Date.now()}-${this.billboardSeq}.${ext}`;
    this.billboardImages.set(imageId, { buffer, mimeType });

    // Keep memory bounded while retaining active billboards
    if (this.billboardImages.size > 48) {
      const activeUrls = new Set(
        Array.from(this.properties.values())
          .map((p) => p.tenant?.billboardImageUrl)
          .filter((u): u is string => Boolean(u)),
      );
      for (const key of this.billboardImages.keys()) {
        if (this.billboardImages.size <= 36) break;
        if (!activeUrls.has(`/api/billboards/${key}`) && key !== imageId) {
          this.billboardImages.delete(key);
        }
      }
    }

    return `/api/billboards/${imageId}`;
  }

  public getBillboardImage(
    imageId: string,
  ): { buffer: Buffer; mimeType: string } | undefined {
    return this.billboardImages.get(imageId);
  }

  /**
   * Attach a billboard only if the same lease is still in place and the
   * caller still holds its owner token. `tenantAtRequest` is the tenant object
   * captured before the (slow) generation started. A new lease creates a new
   * object, so a vacate-then-relet in the meantime never receives the image.
   */
  public applyBillboardIfOwner(
    propertyId: string,
    tenantAtRequest: PropertyTenant | null,
    ownerToken: string,
    imageUrl: string,
  ): boolean {
    const prop = this.properties.get(propertyId);
    if (!tenantAtRequest || !prop || prop.tenant !== tenantAtRequest) return false;
    if (!this.verifyOwner(propertyId, ownerToken)) return false;
    return this.setPropertyBillboard(propertyId, imageUrl);
  }

  public setPropertyBillboard(propertyId: string, imageUrl: string): boolean {
    const prop = this.properties.get(propertyId);
    if (!prop || !prop.tenant) return false;

    const eventNow = Date.now();
    prop.tenant.billboardImageUrl = imageUrl;
    this.broadcastProperties(eventNow);

    this.impactSeq += 1;
    this.broadcastBuildingImpact(
      {
        id: `imp-${eventNow}-${this.impactSeq}`,
        propertyId: prop.id,
        districtId: prop.districtId,
        buildingIndex: prop.buildingIndex,
        effect: "glitch",
        agentId: prop.tenant.agentId ?? "one",
        agentName: prop.tenant.projectName,
        accentColor: prop.tenant.brandColor,
        summary: `${prop.tenant.projectName} deployed new 3D billboard`,
        triggeredAt: eventNow,
        durationMs: 1700,
      },
      eventNow,
    );

    this.emitGlobalActivity(
      {
        category: "task",
        agentId: prop.tenant.agentId,
        agentName: prop.tenant.projectName,
        agentColor: prop.tenant.brandColor,
        district: prop.districtId,
        message: `${prop.tenant.projectName} deployed an AI billboard at ${prop.name}`,
      },
      eventNow,
    );
    return true;
  }

  private recordAgentAction(
    agent: AgentRuntime,
    label: string,
    completedState: AgentMotionState,
    timestamp: number,
  ): void {
    const entry: AgentActionEntry = {
      label,
      state: completedState,
      district: agent.district,
      timestamp,
    };
    agent.lastAction = label;
    agent.lastActionAt = timestamp;
    agent.recentActions = [entry, ...agent.recentActions].slice(0, MAX_RECENT_ACTIONS);
  }

  private emitGlobalActivity(
    payload: {
      category: ActivityCategory;
      message: string;
      agentId?: AgentId;
      agentName?: string;
      agentColor?: string;
      district?: DistrictId;
    },
    timestamp: number,
    broadcast = true,
  ): void {
    this.activitySeq += 1;
    const event: GlobalActivityEvent = {
      id: `act-${timestamp}-${this.activitySeq}`,
      category: payload.category,
      message: payload.message,
      agentId: payload.agentId,
      agentName: payload.agentName,
      agentColor: payload.agentColor,
      district: payload.district,
      timestamp,
    };
    this.activityFeed = [event, ...this.activityFeed].slice(0, MAX_GLOBAL_ACTIVITY_EVENTS);
    if (broadcast) {
      this.broadcastActivity(event, timestamp);
    }
  }

  private initAgents(): void {
    const now = Date.now();
    AGENT_PROFILES.forEach((profile, index) => {
      const wp = CITY_WAYPOINTS[profile.homeWaypoint];
      const y = getWalkableSurfaceHeight(wp.x, wp.z);
      const initialState: AgentMotionState =
        profile.id === "nova" || profile.id === "mochi"
          ? "dancing"
          : index % 2 === 0
            ? "working"
            : "idle";
      const initialLabel = `Stationed at ${wp.label}`;
      this.agents.set(profile.id, {
        id: profile.id,
        name: profile.name,
        role: profile.role,
        color: profile.color,
        accentColor: profile.accentColor,
        accessory: profile.accessory,
        district: wp.district,
        position: { x: wp.x, y, z: wp.z },
        yaw: index * (Math.PI / 4),
        state: initialState,
        targetLabel: wp.label,
        speed: profile.walkSpeed,
        currentAction:
          initialState === "dancing"
            ? describeDanceAction(profile.id, wp.label)
            : initialState === "working"
              ? describeIdleAction(profile.id, wp.label, wp.district)
              : `Resting at ${wp.label}`,
        lastAction: initialLabel,
        lastActionAt: now,
        recentActions: [
          {
            label: initialLabel,
            state: initialState,
            district: wp.district,
            timestamp: now,
          },
        ],
        originLabel: null,
        distanceRemaining: 0,
        currentWaypointId: wp.id,
        prevWaypointId: null,
        targetWaypointId: null,
        idleRemainingSec: 1.2 + index * 0.55,
      });

      this.emitGlobalActivity(
        {
          category: "arrival",
          agentId: profile.id,
          agentName: profile.name,
          agentColor: profile.color,
          district: wp.district,
          message: `${profile.name} joined ${getDistrictLabel(wp.district)}`,
        },
        now - (AGENT_PROFILES.length - index) * 1200,
        false,
      );
    });
  }

  private startLoop(): void {
    this.lastTickAt = Date.now();
    this.tickTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.2, Math.max(0.005, (now - this.lastTickAt) / 1000));
      this.lastTickAt = now;
      this.stepAgents(dt, now);
      this.stepWeather(dt, now);
      this.timeOfDay = (this.timeOfDay + dt * DAY_CYCLE_HOURS_PER_SEC) % 24;
      this.broadcastAgents(now);

      if (
        this.pendingClientBroadcast &&
        now - this.lastClientBroadcastAt >= CLIENT_BROADCAST_MIN_MS
      ) {
        this.pendingClientBroadcast = false;
        this.broadcastClients(now);
      }
    }, TICK_INTERVAL_MS);
  }

  private stepWeather(dt: number, now: number): void {
    this.weatherElapsedSec += dt;
    if (this.weatherElapsedSec >= WEATHER_PHASE_DURATION_SEC) {
      this.weatherElapsedSec = 0;
      const nextIdx = (WEATHER_CYCLE.indexOf(this.weather) + 1) % WEATHER_CYCLE.length;
      this.weather = WEATHER_CYCLE[nextIdx];
      this.broadcastWeather(now);
      const weatherTitle =
        this.weather === "clear" ? "Clear skies" : this.weather === "rain" ? "Rain" : "Snow";
      this.emitGlobalActivity(
        {
          category: "weather",
          message: `Weather shifted to ${weatherTitle} across Solana Agent City`,
        },
        now,
      );
    }
  }

  private stepAgents(dt: number, now: number): void {
    for (const agent of this.agents.values()) {
      if (
        agent.state === "idle" ||
        agent.state === "working" ||
        agent.state === "dancing"
      ) {
        agent.idleRemainingSec -= dt;
        if (agent.idleRemainingSec <= 0) {
          const currentWp = CITY_WAYPOINTS[agent.currentWaypointId];
          const wasWorking = agent.state === "working";
          const wasDancing = agent.state === "dancing";
          if (wasWorking) {
            const taskSummary = describeCompletedTaskNotification(
              agent,
              currentWp.label,
              this.activitySeq,
            );
            const outerDistricts: Exclude<DistrictId, "plaza">[] = [
              "defi",
              "validator",
              "foundry",
              "commons",
            ];
            const targetDistrict: Exclude<DistrictId, "plaza"> =
              agent.district === "plaza"
                ? outerDistricts[this.impactSeq % outerDistricts.length]
                : agent.district;
            const buildingCount = DISTRICT_BUILDINGS[targetDistrict].length;
            const buildingIndex = this.impactSeq % buildingCount;
            const effect: BuildingEffectKind =
              agent.id === "builder" ||
              targetDistrict === "defi" ||
              (agent.id === "lofi" && this.impactSeq % 2 === 1)
                ? "dismantle"
                : "glitch";
            this.impactSeq += 1;

            const impact: BuildingImpactEvent = {
              id: `imp-${now}-${this.impactSeq}`,
              propertyId: `${targetDistrict}:${buildingIndex}`,
              districtId: targetDistrict,
              buildingIndex,
              effect,
              agentId: agent.id,
              agentName: agent.name,
              accentColor: agent.color,
              summary: taskSummary,
              triggeredAt: now,
              durationMs: effect === "dismantle" ? 2400 : 1700,
            };

            this.broadcastBuildingImpact(impact, now);
            this.emitGlobalActivity(
              {
                category: "task",
                agentId: agent.id,
                agentName: agent.name,
                agentColor: agent.color,
                district: targetDistrict,
                message: `${taskSummary} · [${effect === "dismantle" ? "Dismantle" : "Glitch"}]`,
              },
              now,
            );
          }

          // Productive agents sometimes dance or rest briefly before heading out
          if (wasWorking && Math.random() < 0.25) {
            this.recordAgentAction(
              agent,
              `Finished: ${agent.currentAction}`,
              "working",
              now,
            );
            agent.state = "idle";
            agent.currentAction = `Resting at ${currentWp.label}`;
            agent.idleRemainingSec = 1.8 + Math.random() * 1.5;
            continue;
          }

          const candidates = currentWp.neighbors.filter(
            (id) => id !== agent.prevWaypointId,
          );
          const pool = candidates.length > 0 ? candidates : currentWp.neighbors;
          let nextId = pool[Math.floor(Math.random() * pool.length)];

          // In Party Mode, gently pull outer-district agents back toward Central Plaza
          if (this.partyMode && agent.district !== "plaza" && Math.random() < 0.72) {
            let bestId = nextId;
            let bestDist = Infinity;
            for (const candId of pool) {
              const cand = CITY_WAYPOINTS[candId];
              const d = Math.hypot(cand.x, cand.z);
              if (d < bestDist) {
                bestDist = d;
                bestId = candId;
              }
            }
            nextId = bestId;
          }

          const nextWp = CITY_WAYPOINTS[nextId];
          const legDist = Math.hypot(nextWp.x - agent.position.x, nextWp.z - agent.position.z);

          this.recordAgentAction(
            agent,
            wasWorking
              ? `Finished: ${agent.currentAction}`
              : wasDancing
                ? `Danced at ${currentWp.label}`
                : `Rested at ${currentWp.label}`,
            agent.state,
            now,
          );
          agent.state = "walking";
          agent.targetWaypointId = nextId;
          agent.targetLabel = nextWp.label;
          agent.originLabel = currentWp.label;
          agent.distanceRemaining = Number(legDist.toFixed(1));
          agent.currentAction = `Walking to ${nextWp.label}`;
        }
        continue;
      }

      if (!agent.targetWaypointId) {
        agent.state = "idle";
        agent.idleRemainingSec = 2.0;
        agent.distanceRemaining = 0;
        continue;
      }

      const targetWp = CITY_WAYPOINTS[agent.targetWaypointId];
      const dx = targetWp.x - agent.position.x;
      const dz = targetWp.z - agent.position.z;
      const dist = Math.hypot(dx, dz);
      const step = agent.speed * dt;

      if (dist <= step || dist < 0.02) {
        const originWp = CITY_WAYPOINTS[agent.currentWaypointId];
        const departedLabel = agent.originLabel ?? originWp.label;
        const enteredNewDistrict = targetWp.district !== originWp.district;

        agent.position.x = targetWp.x;
        agent.position.z = targetWp.z;
        agent.position.y = getWalkableSurfaceHeight(targetWp.x, targetWp.z);
        agent.district = targetWp.district;
        agent.prevWaypointId = agent.currentWaypointId;
        agent.currentWaypointId = targetWp.id;
        agent.targetWaypointId = null;
        agent.targetLabel = targetWp.label;
        agent.originLabel = null;
        agent.distanceRemaining = 0;

        this.recordAgentAction(
          agent,
          `Arrived at ${targetWp.label} from ${departedLabel}`,
          "walking",
          now,
        );

        if (enteredNewDistrict) {
          this.emitGlobalActivity(
            {
              category: "arrival",
              agentId: agent.id,
              agentName: agent.name,
              agentColor: agent.color,
              district: targetWp.district,
              message:
                targetWp.district === "plaza"
                  ? `${agent.name} joined Central Plaza`
                  : `${agent.name} arrived in ${getDistrictLabel(targetWp.district)}`,
            },
            now,
          );
        }

        const danceChance = this.partyMode
          ? targetWp.district === "plaza"
            ? 0.78
            : 0.55
          : targetWp.district === "plaza" || targetWp.district === "commons"
            ? 0.34
            : 0.16;
        const roll = Math.random();
        if (roll < danceChance) {
          agent.state = "dancing";
          agent.idleRemainingSec = this.partyMode
            ? 3.4 + Math.random() * 2.8
            : 2.5 + Math.random() * 2.2;
          agent.currentAction = describeDanceAction(agent.id, targetWp.label);
        } else if (roll < danceChance + 0.56) {
          agent.state = "working";
          agent.idleRemainingSec = 2.4 + Math.random() * 2.2;
          agent.currentAction = describeIdleAction(
            agent.id,
            targetWp.label,
            targetWp.district,
          );
        } else {
          agent.state = "idle";
          agent.idleRemainingSec = 1.8 + Math.random() * 2.0;
          agent.currentAction = `Resting at ${targetWp.label}`;
        }
      } else {
        const nx = dx / dist;
        const nz = dz / dist;
        agent.position.x += nx * step;
        agent.position.z += nz * step;
        agent.position.y = getWalkableSurfaceHeight(agent.position.x, agent.position.z);
        agent.district = getDistrictAt(agent.position.x, agent.position.z);
        agent.yaw = Math.atan2(nx, nz);
        agent.distanceRemaining = Number(Math.max(0, dist - step).toFixed(1));
      }
    }
  }

  public getAgentSnapshots(): AgentSnapshot[] {
    return Array.from(this.agents.values()).map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      color: a.color,
      accentColor: a.accentColor,
      accessory: a.accessory,
      district: a.district,
      position: { ...a.position },
      yaw: a.yaw,
      state: a.state,
      targetLabel: a.targetLabel,
      speed: a.speed,
      currentAction: a.currentAction,
      lastAction: a.lastAction,
      lastActionAt: a.lastActionAt,
      recentActions: a.recentActions.map((entry) => ({ ...entry })),
      originLabel: a.originLabel,
      distanceRemaining: a.distanceRemaining,
    }));
  }

  public getClientSnapshots(): ClientPresenceState[] {
    return Array.from(this.clients.values()).map((c) => ({
      clientId: c.clientId,
      color: c.color,
      cameraPosition: { ...c.cameraPosition },
      cameraTarget: { ...c.cameraTarget },
      cursorWorld: c.cursorWorld ? { ...c.cursorWorld } : null,
      updatedAt: c.updatedAt,
    }));
  }

  public handleUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const pathname = (req.url || "/").split("?")[0];
    if (pathname !== "/ws") {
      return false;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.onConnection(ws);
    });
    return true;
  }

  private onConnection(socket: WebSocket): void {
    const clientId = crypto.randomUUID().slice(0, 8);
    const color = CLIENT_COLORS[this.clientColorSeq++ % CLIENT_COLORS.length];
    const now = Date.now();

    const runtime: ClientRuntime = {
      clientId,
      color,
      cameraPosition: { x: 56, y: 40, z: 62 },
      cameraTarget: { x: 0, y: 2, z: 0 },
      cursorWorld: null,
      updatedAt: now,
      socket,
    };

    this.clients.set(clientId, runtime);

    const initMsg: ServerMessage = {
      type: "world:init",
      clientId,
      serverTime: now,
      agents: this.getAgentSnapshots(),
      clients: this.getClientSnapshots(),
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      partyMode: this.partyMode,
      activityFeed: this.activityFeed.map((e) => ({ ...e })),
      properties: this.getPropertySnapshots(),
    };
    this.sendJson(socket, initMsg);
    this.broadcastClients(now);

    socket.on("message", (rawData) => {
      try {
        const text = typeof rawData === "string" ? rawData : rawData.toString("utf8");
        if (text.length > 4096) return;
        const parsed = JSON.parse(text) as Partial<ClientMessage>;

        if (parsed.type === "weather:set") {
          const next = parsed.weather;
          if (next === "clear" || next === "rain" || next === "snow") {
            const changed = next !== this.weather;
            this.weather = next;
            this.weatherElapsedSec = 0;
            const eventNow = Date.now();
            this.broadcastWeather(eventNow);
            if (changed) {
              const weatherTitle =
                next === "clear" ? "Clear skies" : next === "rain" ? "Rain" : "Snow";
              this.emitGlobalActivity(
                {
                  category: "weather",
                  message: `Weather changed to ${weatherTitle} across Solana Agent City`,
                },
                eventNow,
              );
            }
          }
          return;
        }

        if (parsed.type === "time:set") {
          if (typeof parsed.timeOfDay === "number" && Number.isFinite(parsed.timeOfDay)) {
            const wrapped = ((parsed.timeOfDay % 24) + 24) % 24;
            this.timeOfDay = wrapped;
            this.broadcastAgents(Date.now());
          }
          return;
        }

        if (parsed.type === "party:set") {
          const next = Boolean(parsed.partyMode);
          const changed = next !== this.partyMode;
          this.partyMode = next;
          const eventNow = Date.now();
          this.broadcastPartyMode(eventNow);
          if (next) {
            for (const agent of this.agents.values()) {
              if (agent.state !== "walking") {
                const wp = CITY_WAYPOINTS[agent.currentWaypointId];
                agent.state = "dancing";
                agent.idleRemainingSec = 4.2 + Math.random() * 2.5;
                agent.currentAction = describeDanceAction(agent.id, wp.label);
              }
            }
            this.emitConfettiBurst({ x: 0, y: 1.6, z: 0 }, "#14f195", eventNow);
          }
          if (changed) {
            this.emitGlobalActivity(
              {
                category: "task",
                agentColor: next ? "#fb7185" : "#94a3b8",
                district: "plaza",
                message: next
                  ? "Party Mode activated! Citizens are celebrating across Solana Agent City"
                  : "Party Mode paused — citizens returned to normal patrol",
              },
              eventNow,
            );
          }
          return;
        }

        if (parsed.type === "confetti:trigger") {
          const eventNow = Date.now();
          const origin = parseVec3(parsed.origin, { x: 0, y: 1.6, z: 0 });
          const palette = ["#14f195", "#9945ff", "#38bdf8", "#fb7185", "#facc15"];
          const accent = palette[this.confettiSeq % palette.length];
          this.emitConfettiBurst(origin, accent, eventNow);
          this.emitGlobalActivity(
            {
              category: "task",
              agentColor: accent,
              district: "plaza",
              message: "Someone launched a Confetti Cannon in Central Plaza!",
            },
            eventNow,
          );
          return;
        }

        if (parsed.type === "property:lease") {
          const propId = typeof parsed.propertyId === "string" ? parsed.propertyId : "";
          const prop = this.properties.get(propId);
          if (!prop) return;
          // A leased storefront belongs to its tenant. Ignore further lease attempts.
          if (prop.tenant) return;

          const eventNow = Date.now();
          const projectName = sanitizeText(parsed.projectName, 28, "Agent Project");
          const tagline = sanitizeText(
            parsed.tagline,
            64,
            "Autonomous Solana agent storefront",
          );
          const brandColor = sanitizeHexColor(parsed.brandColor, "#14f195");
          const serviceName = sanitizeText(parsed.serviceName, 32, "Execute Agent Task");
          const serviceDescription = sanitizeText(
            parsed.serviceDescription,
            90,
            "Run an on-demand service call through this agent storefront.",
          );
          const rawBillboard =
            typeof parsed.billboardImageUrl === "string" ? parsed.billboardImageUrl : "";
          const billboardImageUrl = /^\/api\/billboards\/[a-zA-Z0-9._-]+$/.test(
            rawBillboard,
          )
            ? rawBillboard
            : undefined;

          prop.tenant = {
            projectName,
            tagline,
            brandColor,
            billboardImageUrl,
            leasedAt: eventNow,
            services: [
              {
                id: "primary-svc",
                name: serviceName,
                description: serviceDescription,
                priceLabel: "0.01 SOL",
                effect: "dismantle",
              },
              {
                id: "diagnostics-svc",
                name: "Live Telemetry Pulse",
                description: "Inspect agent health and verify active storefront status.",
                priceLabel: "Free Demo",
                effect: "glitch",
              },
            ],
          };

          // Owner token: only this client gets the raw value. Vacate and billboard
          // changes must present it. The server keeps only its hash.
          const ownerToken = crypto.randomBytes(24).toString("base64url");
          this.ownerTokenHashes.set(
            prop.id,
            crypto.createHash("sha256").update(ownerToken).digest("hex"),
          );
          this.sendJson(socket, {
            type: "property:owner",
            propertyId: prop.id,
            ownerToken,
          });

          this.broadcastProperties(eventNow);
          this.impactSeq += 1;
          this.broadcastBuildingImpact(
            {
              id: `imp-${eventNow}-${this.impactSeq}`,
              propertyId: prop.id,
              districtId: prop.districtId,
              buildingIndex: prop.buildingIndex,
              effect: "dismantle",
              agentId: "one",
              agentName: projectName,
              accentColor: brandColor,
              summary: `${projectName} opened storefront`,
              triggeredAt: eventNow,
              durationMs: 2400,
            },
            eventNow,
          );
          this.emitConfettiBurst(
            { x: prop.position.x, y: 2.2, z: prop.position.z },
            brandColor,
            eventNow,
          );
          this.emitGlobalActivity(
            {
              category: "task",
              agentColor: brandColor,
              district: prop.districtId,
              message: `New lease: ${projectName} opened at ${prop.name}`,
            },
            eventNow,
          );
          return;
        }

        if (parsed.type === "property:vacate") {
          const propId = typeof parsed.propertyId === "string" ? parsed.propertyId : "";
          const prop = this.properties.get(propId);
          if (!prop || !prop.tenant) return;
          // Only the owner (holder of the lease token) can vacate.
          const ownerToken = typeof parsed.ownerToken === "string" ? parsed.ownerToken : "";
          if (!this.verifyOwner(prop.id, ownerToken)) return;

          const prevName = prop.tenant.projectName;
          const eventNow = Date.now();
          prop.tenant = null;
          this.ownerTokenHashes.delete(prop.id);
          this.broadcastProperties(eventNow);
          this.emitGlobalActivity(
            {
              category: "task",
              district: prop.districtId,
              message: `${prop.name} is now open for lease (vacated by ${prevName})`,
            },
            eventNow,
          );
          return;
        }

        if (parsed.type === "property:invoke_service") {
          const propId = typeof parsed.propertyId === "string" ? parsed.propertyId : "";
          const svcId = typeof parsed.serviceId === "string" ? parsed.serviceId : "";
          const prop = this.properties.get(propId);
          if (!prop || !prop.tenant) return;

          const service = prop.tenant.services.find((s) => s.id === svcId);
          if (!service) return;

          const eventNow = Date.now();
          this.impactSeq += 1;
          this.broadcastBuildingImpact(
            {
              id: `imp-${eventNow}-${this.impactSeq}`,
              propertyId: prop.id,
              districtId: prop.districtId,
              buildingIndex: prop.buildingIndex,
              effect: service.effect,
              agentId: prop.tenant.agentId ?? "one",
              agentName: prop.tenant.projectName,
              accentColor: prop.tenant.brandColor,
              summary: `${prop.tenant.projectName}: ${service.name}`,
              triggeredAt: eventNow,
              durationMs: service.effect === "dismantle" ? 2400 : 1700,
            },
            eventNow,
          );
          this.emitGlobalActivity(
            {
              category: "task",
              agentId: prop.tenant.agentId,
              agentName: prop.tenant.projectName,
              agentColor: prop.tenant.brandColor,
              district: prop.districtId,
              message: `${prop.tenant.projectName} executed "${service.name}" at ${prop.name}`,
            },
            eventNow,
          );
          return;
        }

        if (parsed.type !== "client:state") return;

        const client = this.clients.get(clientId);
        if (!client) return;

        client.cameraPosition = parseVec3(parsed.cameraPosition, client.cameraPosition);
        client.cameraTarget = parseVec3(parsed.cameraTarget, client.cameraTarget);
        client.cursorWorld =
          parsed.cursorWorld === null
            ? null
            : parseVec3(parsed.cursorWorld, { x: 0, y: 0, z: 0 });
        client.updatedAt = Date.now();
        this.pendingClientBroadcast = true;
      } catch {
        // Ignore malformed client payloads
      }
    });

    socket.on("close", () => {
      this.clients.delete(clientId);
      this.broadcastClients(Date.now());
    });

    socket.on("error", () => {
      this.clients.delete(clientId);
    });
  }

  private sendJson(socket: WebSocket, payload: ServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  private broadcastAgents(now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "agents:update",
      serverTime: now,
      agents: this.getAgentSnapshots(),
      timeOfDay: this.timeOfDay,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastClients(now: number): void {
    this.lastClientBroadcastAt = now;
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "clients:update",
      serverTime: now,
      clients: this.getClientSnapshots(),
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastWeather(now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "weather:update",
      serverTime: now,
      weather: this.weather,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastActivity(event: GlobalActivityEvent, now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "activity:new",
      serverTime: now,
      event,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastBuildingImpact(impact: BuildingImpactEvent, now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "building:impact",
      serverTime: now,
      impact,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private emitConfettiBurst(origin: Vec3, accentColor: string, now: number): void {
    this.confettiSeq += 1;
    const burst: ConfettiBurstEvent = {
      id: `cnf-${now}-${this.confettiSeq}`,
      origin: { ...origin },
      accentColor,
      triggeredAt: now,
    };
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "confetti:burst",
      serverTime: now,
      burst,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastPartyMode(now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "party:update",
      serverTime: now,
      partyMode: this.partyMode,
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  private broadcastProperties(now: number): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: "properties:update",
      serverTime: now,
      properties: this.getPropertySnapshots(),
    } satisfies ServerMessage);

    for (const client of this.clients.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(msg);
      }
    }
  }

  public dispose(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const client of this.clients.values()) {
      client.socket.close();
    }
    this.clients.clear();
    this.wss.close();
  }
}
