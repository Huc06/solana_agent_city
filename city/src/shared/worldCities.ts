// World atlas markers. Only the live city is real: the other seven are roadmap
// markers. They carry no stats, no fiber links and cannot be entered, so the
// map never shows state the city cannot verify.

export interface WorldCitySpec {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  coordLabel: string;
  accentColor: string;
  tagline: string;
  live: boolean;
}

export const LIVE_CITY_ID = "solana-agent-city";

export const WORLD_CITIES: WorldCitySpec[] = [
  {
    id: "solana-agent-city",
    name: "Solana Agent City",
    region: "North America · West Coast",
    lat: 34.05,
    lon: -118.25,
    coordLabel: "34.1°N · 118.3°W",
    accentColor: "#14f195",
    tagline: "Live city: four districts, Central Plaza and Del Perro Pier.",
    live: true,
  },
  {
    id: "manhattan-terminal",
    name: "Manhattan Terminal",
    region: "North America · East Coast",
    lat: 40.71,
    lon: -74.0,
    coordLabel: "40.7°N · 74.0°W",
    accentColor: "#f59e0b",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "sao-paulo-commons",
    name: "São Paulo Commons",
    region: "South America",
    lat: -23.55,
    lon: -46.63,
    coordLabel: "23.6°S · 46.6°W",
    accentColor: "#4ade80",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "zurich-citadel",
    name: "Zurich Validator Citadel",
    region: "Europe · Alpine Core",
    lat: 47.37,
    lon: 8.54,
    coordLabel: "47.4°N · 8.5°E",
    accentColor: "#38bdf8",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "berlin-lofi",
    name: "Berlin Lofi Commons",
    region: "Europe · Central",
    lat: 52.52,
    lon: 13.4,
    coordLabel: "52.5°N · 13.4°E",
    accentColor: "#9945ff",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "dubai-oasis",
    name: "Dubai Sol Oasis",
    region: "Middle East · Gulf",
    lat: 25.2,
    lon: 55.27,
    coordLabel: "25.2°N · 55.3°E",
    accentColor: "#facc15",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "singapore-port",
    name: "Singapore Liquidity Port",
    region: "Asia-Pacific · Maritime Hub",
    lat: 1.35,
    lon: 103.82,
    coordLabel: "1.4°N · 103.8°E",
    accentColor: "#22d3ee",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
  {
    id: "neon-tokyo",
    name: "Neon Tokyo Foundry",
    region: "East Asia · Pacific Rim",
    lat: 35.68,
    lon: 139.69,
    coordLabel: "35.7°N · 139.7°E",
    accentColor: "#fb7185",
    tagline: "Roadmap city. Not connected yet.",
    live: false,
  },
];

export function getWorldCityById(id: string): WorldCitySpec {
  return WORLD_CITIES.find((c) => c.id === id) ?? WORLD_CITIES[0];
}
