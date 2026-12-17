/* ============================================================
   GLOW CANYON — continuous (swept) collision detection.

   The ball can travel many world units in a single frame at high
   speed / low frame rate, so testing only its instantaneous
   position lets it skip clean through a hazard ("tunneling").
   Every hazard test therefore sweeps the ball's motion segment
   from its previous position to its current one.

   All functions are allocation-free in the hot path: pass in a
   scratch vector where indicated.
   ============================================================ */

/**
 * Swept test: does the segment p0 -> p1 intersect the sphere (c, R)?
 * Returns true on the *first* contact anywhere along the segment.
 * Uses a scratch vector to avoid per-frame allocation.
 */
export function sweptSphere(p0, p1, c, R, scratch) {
  // d = p1 - p0, f = p0 - c
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const fx = p0.x - c.x, fy = p0.y - c.y, fz = p0.z - c.z;

  const a = dx * dx + dy * dy + dz * dz;

  // Degenerate segment: fall back to a plain point test.
  if (a < 1e-12) {
    return fx * fx + fy * fy + fz * fz <= R * R;
  }

  const b = 2 * (fx * dx + fy * dy + fz * dz);
  let cc = fx * fx + fy * fy + fz * fz - R * R;

  // Already overlapping at the start of the frame.
  if (cc <= 0) return true;

  const disc = b * b - 4 * a * cc;
  if (disc < 0) return false;

  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1;
}

/**
 * Did the motion from z0 to z1 cross the plane z == planeZ?
 * Direction-agnostic, so it works for the ball (-Z) and for anything else.
 */
export function crossedPlane(z0, z1, planeZ) {
  return (z0 - planeZ) * (z1 - planeZ) <= 0 && z0 !== z1;
}

/**
 * Closest distance squared between the segment p0->p1 and point c.
 * Used for near-miss detection, which must also be swept so that a
 * fast pass still counts.
 */
export function segmentPointDistanceSq(p0, p1, c) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const a = dx * dx + dy * dy + dz * dz;
  let t = 0;
  if (a > 1e-12) {
    t = -((p0.x - c.x) * dx + (p0.y - c.y) * dy + (p0.z - c.z) * dz) / a;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
  }
  const px = p0.x + dx * t - c.x;
  const py = p0.y + dy * t - c.y;
  const pz = p0.z + dz * t - c.z;
  return px * px + py * py + pz * pz;
}

/**
 * Analytic canyon-wall contact test, swept across the frame.
   The playable corridor at depth z is centred on `centre` with the
   ball's centre limited to |lateral - centre| <= halfWidth - radius.
   We evaluate both endpoints of the swept lateral motion.
 */
export function wallContact(prevLateral, lateral, centre, halfWidth, radius) {
  const lim = halfWidth - radius;
  return Math.max(
    Math.abs(prevLateral - centre),
    Math.abs(lateral - centre)
  ) >= lim - 0.03;
}
