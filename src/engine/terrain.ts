import { MapId } from '../types/ballistics';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic multi-octave terrain heightfield shared by MapBuilder,
 * Ballistics physics, AI navigation/LOS, and Player ground clamping.
 */
export function getTerrainHeight(mapId: MapId, x: number, z: number): number {
  if (mapId === 'range') {
    // Raised concrete shooting deck around z in [-6, 16], x in [-32, 32]
    const inDeckX = 1 - smoothstep(28, 36, Math.abs(x));
    const inDeckZ =
      smoothstep(-10, -4, z) * (1 - smoothstep(12, 20, z));
    const deckMask = inDeckX * inDeckZ;

    // Gentle downrange rolling earthen terrain + elevated side flank hills
    const downrangeMask = smoothstep(-10, -34, z);
    const valleyRolls =
      (Math.sin(x * 0.045) * 1.4 +
        Math.cos(z * 0.032) * 1.1 +
        Math.sin((x + z) * 0.024) * 0.9) *
      downrangeMask;
    const flankHills =
      smoothstep(38, 95, Math.abs(x)) *
      (5.2 + Math.sin(z * 0.035) * 2.4) *
      smoothstep(15, -30, z);
    const farRise = smoothstep(-210, -390, z) * 4.5;

    const raw = Math.max(-1.6, valleyRolls + flankHills + farRise);
    return deckMask * 0.2 + (1 - deckMask) * raw;
  }

  if (mapId === 'port') {
    // Main harbor apron around spawn & central yard, plus sunken drydock & raised north cargo tier
    const spawnFlat =
      (1 - smoothstep(26, 48, Math.abs(x))) *
      smoothstep(-28, 8, z);

    // Sunken western drydock basin
    const drydockX =
      smoothstep(-115, -92, x) * (1 - smoothstep(-58, -36, x));
    const drydockZ =
      smoothstep(-165, -142, z) * (1 - smoothstep(-62, -40, z));
    const drydockDip = -2.2 * drydockX * drydockZ;

    // Elevated northern command pier & loading ramp
    const northTier = smoothstep(-158, -184, z) * 3.4;

    // Subtle concrete apron grade + eastern ramp mound
    const eastRamp =
      smoothstep(44, 78, x) *
      (1 - smoothstep(105, 138, x)) *
      smoothstep(-135, -108, z) *
      (1 - smoothstep(-65, -42, z)) *
      2.6;

    const ripples =
      (Math.sin(x * 0.035) * 0.45 + Math.cos(z * 0.03) * 0.45) *
      (1 - spawnFlat);

    return drydockDip + northTier + eastRamp + ripples;
  }

  if (mapId === 'desert') {
    // Dramatic rolling sand dunes, dry wadi riverbed trench, and elevated sniper plateaus
    const spawnFlatten =
      (1 - smoothstep(14, 34, Math.abs(x))) *
      smoothstep(-10, 18, z);

    const dunes =
      Math.sin(x * 0.032 + Math.cos(z * 0.022) * 1.4) * 3.2 +
      Math.cos(z * 0.026 - x * 0.015) * 2.6 +
      Math.sin((x - z) * 0.048) * 1.15;

    // Dry wadi canyon dip winding through mid-map
    const wadiCenterX = Math.sin(z * 0.025) * 32;
    const wadiMask =
      (1 - smoothstep(8, 26, Math.abs(x - wadiCenterX))) *
      smoothstep(-28, -58, z) *
      (1 - smoothstep(-215, -260, z));
    const wadiDip = -3.4 * wadiMask;

    // Outer canyon ridges & elevated observatory plateau in the north
    const sideRidges = smoothstep(55, 165, Math.abs(x)) * 8.5;
    const northPlateau = smoothstep(-175, -245, z) * 4.8;

    return (
      (dunes + wadiDip + sideRidges + northPlateau) * (1 - spawnFlatten * 0.88)
    );
  }

  if (mapId === 'night_city') {
    // Refinery courtyard with sunken central utility canal & raised outer loading docks
    const spawnFlat =
      (1 - smoothstep(16, 36, Math.abs(x))) *
      smoothstep(-14, 18, z);

    const canalMask =
      (1 - smoothstep(7, 16, Math.abs(x))) *
      smoothstep(-42, -62, z) *
      (1 - smoothstep(-158, -182, z));
    const canalDip = -2.1 * canalMask;

    const sideDocks = smoothstep(38, 72, Math.abs(x)) * 2.8;
    const northDeck = smoothstep(-168, -205, z) * 3.4;
    const micro =
      (Math.sin(x * 0.05) * 0.35 + Math.cos(z * 0.045) * 0.35) *
      (1 - spawnFlat);

    return canalDip + sideDocks + northDeck + micro;
  }

  // arctic_outpost: Rolling glacial snowdrifts, frozen ravine, and elevated radar ridge
  const spawnFlat =
    (1 - smoothstep(14, 34, Math.abs(x))) *
    smoothstep(-8, 18, z);

  const drifts =
    Math.sin(x * 0.036 + z * 0.018) * 2.8 +
    Math.cos(z * 0.032 - x * 0.02) * 2.4 +
    Math.sin(x * 0.08 + z * 0.06) * 0.75;

  const ravineMask =
    (1 - smoothstep(10, 28, Math.abs(x - 12))) *
    smoothstep(-40, -72, z) *
    (1 - smoothstep(-140, -172, z));
  const ravineDip = -3.0 * ravineMask;

  const radarRidge =
    (1 - smoothstep(22, 60, Math.abs(x))) *
    smoothstep(-155, -205, z) *
    (1 - smoothstep(-265, -310, z)) *
    5.4;

  const flankGlacier = smoothstep(58, 155, Math.abs(x)) * 9.5;

  return (
    (drifts + ravineDip + radarRidge + flankGlacier) *
    (1 - spawnFlat * 0.9)
  );
}

export function getTerrainSlopeNormal(
  mapId: MapId,
  x: number,
  z: number,
): { nx: number; ny: number; nz: number } {
  const eps = 0.6;
  const hL = getTerrainHeight(mapId, x - eps, z);
  const hR = getTerrainHeight(mapId, x + eps, z);
  const hD = getTerrainHeight(mapId, x, z - eps);
  const hU = getTerrainHeight(mapId, x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const len = Math.hypot(-dx, 1, -dz) || 1;
  return { nx: -dx / len, ny: 1 / len, nz: -dz / len };
}
