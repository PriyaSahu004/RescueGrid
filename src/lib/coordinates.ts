import type { Coordinates } from "@/types/rescuegrid";

export interface SectorDefinition {
  name: string;
  coordinates: Coordinates;
  zoneLabel: string;
}

export const CITY_SECTORS: Record<string, SectorDefinition> = {
  "Sector A": {
    name: "Sector A",
    coordinates: { x: 15, y: 20 },
    zoneLabel: "Industrial Refinery & North Depot",
  },
  "Sector B": {
    name: "Sector B",
    coordinates: { x: 52, y: 25 },
    zoneLabel: "Central Metro & General Hospital",
  },
  "Sector C": {
    name: "Sector C",
    coordinates: { x: 80, y: 72 },
    zoneLabel: "Riverfront Basin & Lowlands",
  },
  "Sector D": {
    name: "Sector D",
    coordinates: { x: 35, y: 68 },
    zoneLabel: "Highway 9 Interchange",
  },
  "Sector E": {
    name: "Sector E",
    coordinates: { x: 64, y: 50 },
    zoneLabel: "Civic Plaza & Transit Hub",
  },
  "Sector F": {
    name: "Sector F",
    coordinates: { x: 20, y: 82 },
    zoneLabel: "South Logistics Terminal",
  },
};

export function resolveSectorCoordinates(location: string): Coordinates {
  const normalized = location.trim().toLowerCase();
  for (const [key, sector] of Object.entries(CITY_SECTORS)) {
    if (
      normalized.includes(key.toLowerCase()) ||
      normalized.includes(sector.zoneLabel.toLowerCase())
    ) {
      return { ...sector.coordinates };
    }
  }
  // Deterministic fallback coordinate inside the 100x100 km simulated grid
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) % 100;
  }
  return {
    x: 15 + (hash % 70),
    y: 15 + ((hash * 7) % 70),
  };
}

export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  // Grid unit = 0.25 km so sectors span ~8-20 km
  return Math.round(Math.hypot(dx, dy) * 0.25 * 10) / 10;
}
