import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentSnapshot,
  BuildingImpactEvent,
  CityProperty,
  ClientMessage,
  ClientPresenceState,
  ConfettiBurstEvent,
  GlobalActivityEvent,
  ServerMessage,
  Vec3,
  WeatherState,
} from "../../shared/types";

export interface ActiveBuildingImpact {
  impact: BuildingImpactEvent;
  localStartedAt: number;
}

export interface CitySocketState {
  connected: boolean;
  clientId: string | null;
  agents: AgentSnapshot[];
  clients: ClientPresenceState[];
  weather: WeatherState;
  timeOfDay: number;
  partyMode: boolean;
  lastConfettiBurst: ConfettiBurstEvent | null;
  activityFeed: GlobalActivityEvent[];
  properties: CityProperty[];
  agentsRef: React.MutableRefObject<AgentSnapshot[]>;
  timeOfDayRef: React.MutableRefObject<number>;
  buildingImpactsRef: React.MutableRefObject<Map<string, ActiveBuildingImpact>>;
  confettiBurstsRef: React.MutableRefObject<ConfettiBurstEvent[]>;
  sendClientState: (
    cameraPosition: Vec3,
    cameraTarget: Vec3,
    cursorWorld: Vec3 | null,
  ) => void;
  setWeather: (weather: WeatherState) => void;
  setTimeOfDay: (hour: number) => void;
  setPartyMode: (partyMode: boolean) => void;
  triggerConfetti: (origin?: Vec3) => void;
  leaseProperty: (input: {
    propertyId: string;
    projectName: string;
    tagline: string;
    brandColor: string;
    serviceName: string;
    serviceDescription: string;
    billboardImageUrl?: string;
  }) => void;
  vacateProperty: (propertyId: string) => void;
  getOwnerToken: (propertyId: string) => string | undefined;
  invokePropertyService: (propertyId: string, serviceId: string) => void;
}

export function useCitySocket(): CitySocketState {
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [agents, setAgents] = useState<AgentSnapshot[]>([]);
  const [clients, setClients] = useState<ClientPresenceState[]>([]);
  const [weather, setWeatherState] = useState<WeatherState>("clear");
  const [timeOfDay, setTimeOfDayState] = useState<number>(10.5);
  const [partyMode, setPartyModeState] = useState(false);
  const [lastConfettiBurst, setLastConfettiBurst] = useState<ConfettiBurstEvent | null>(
    null,
  );
  const [activityFeed, setActivityFeed] = useState<GlobalActivityEvent[]>([]);
  const [properties, setProperties] = useState<CityProperty[]>([]);

  const agentsRef = useRef<AgentSnapshot[]>([]);
  const timeOfDayRef = useRef<number>(10.5);
  const buildingImpactsRef = useRef<Map<string, ActiveBuildingImpact>>(new Map());
  const confettiBurstsRef = useRef<ConfettiBurstEvent[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  // Owner tokens for storefronts this tab leased. Kept in memory only, so a
  // reload or reconnect loses them (see the note in the PR).
  const ownerTokensRef = useRef<Map<string, string>>(new Map());
  const lastUiSyncRef = useRef(0);
  const lastSendAtRef = useRef(0);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          if (msg.type === "world:init") {
            setClientId(msg.clientId);
            agentsRef.current = msg.agents;
            timeOfDayRef.current = msg.timeOfDay;
            setAgents(msg.agents);
            setClients(msg.clients);
            setWeatherState(msg.weather);
            setTimeOfDayState(msg.timeOfDay);
            setPartyModeState(Boolean(msg.partyMode));
            setActivityFeed(msg.activityFeed ?? []);
            setProperties(msg.properties ?? []);
          } else if (msg.type === "agents:update") {
            agentsRef.current = msg.agents;
            timeOfDayRef.current = msg.timeOfDay;
            const now = performance.now();
            // Throttle React HUD state updates to ~4 Hz while 3D loop reads refs at 60 fps
            if (now - lastUiSyncRef.current >= 240) {
              lastUiSyncRef.current = now;
              setAgents(msg.agents);
              setTimeOfDayState(msg.timeOfDay);
            }
          } else if (msg.type === "clients:update") {
            setClients(msg.clients);
          } else if (msg.type === "weather:update") {
            setWeatherState(msg.weather);
          } else if (msg.type === "party:update") {
            setPartyModeState(msg.partyMode);
          } else if (msg.type === "confetti:burst") {
            confettiBurstsRef.current.push(msg.burst);
            setLastConfettiBurst(msg.burst);
          } else if (msg.type === "activity:new") {
            setActivityFeed((prev) => [msg.event, ...prev].slice(0, 24));
          } else if (msg.type === "building:impact") {
            buildingImpactsRef.current.set(msg.impact.propertyId, {
              impact: msg.impact,
              localStartedAt: performance.now(),
            });
          } else if (msg.type === "properties:update") {
            setProperties(msg.properties);
          } else if (msg.type === "property:owner") {
            ownerTokensRef.current.set(msg.propertyId, msg.ownerToken);
          }
        } catch {
          // Ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        wsRef.current = null;
        const delay = Math.min(4000, 400 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const sendClientState = useCallback(
    (cameraPosition: Vec3, cameraTarget: Vec3, cursorWorld: Vec3 | null) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const now = performance.now();
      if (now - lastSendAtRef.current < 80) return;
      lastSendAtRef.current = now;

      const payload: ClientMessage = {
        type: "client:state",
        cameraPosition,
        cameraTarget,
        cursorWorld,
      };
      ws.send(JSON.stringify(payload));
    },
    [],
  );

  const setWeather = useCallback((nextWeather: WeatherState) => {
    setWeatherState(nextWeather);
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: ClientMessage = {
      type: "weather:set",
      weather: nextWeather,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  const setTimeOfDay = useCallback((hour: number) => {
    const wrapped = ((hour % 24) + 24) % 24;
    timeOfDayRef.current = wrapped;
    setTimeOfDayState(wrapped);
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: ClientMessage = {
      type: "time:set",
      timeOfDay: wrapped,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  const setPartyMode = useCallback((nextParty: boolean) => {
    setPartyModeState(nextParty);
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: ClientMessage = {
      type: "party:set",
      partyMode: nextParty,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  const triggerConfetti = useCallback((origin?: Vec3) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: ClientMessage = {
      type: "confetti:trigger",
      origin,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  const leaseProperty = useCallback(
    (input: {
      propertyId: string;
      projectName: string;
      tagline: string;
      brandColor: string;
      serviceName: string;
      serviceDescription: string;
      billboardImageUrl?: string;
    }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const payload: ClientMessage = {
        type: "property:lease",
        ...input,
      };
      ws.send(JSON.stringify(payload));
    },
    [],
  );

  const vacateProperty = useCallback((propertyId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const ownerToken = ownerTokensRef.current.get(propertyId);
    if (!ownerToken) return; // Not the owner in this tab: the server would ignore it anyway.
    const payload: ClientMessage = {
      type: "property:vacate",
      propertyId,
      ownerToken,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  const getOwnerToken = useCallback(
    (propertyId: string): string | undefined => ownerTokensRef.current.get(propertyId),
    [],
  );

  const invokePropertyService = useCallback((propertyId: string, serviceId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: ClientMessage = {
      type: "property:invoke_service",
      propertyId,
      serviceId,
    };
    ws.send(JSON.stringify(payload));
  }, []);

  return {
    connected,
    clientId,
    agents,
    clients,
    weather,
    timeOfDay,
    partyMode,
    lastConfettiBurst,
    activityFeed,
    properties,
    agentsRef,
    timeOfDayRef,
    buildingImpactsRef,
    confettiBurstsRef,
    sendClientState,
    setWeather,
    setTimeOfDay,
    setPartyMode,
    triggerConfetti,
    leaseProperty,
    vacateProperty,
    getOwnerToken,
    invokePropertyService,
  };
}
