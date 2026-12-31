import type { Device, Edge } from '../types';

export interface SimNode {
  id: string;
  device: Device;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  orbit: number;
  angle: number;
  pinned: boolean;
  bornAt: number;
}

interface SimEdge {
  source: string;
  target: string;
  weight: number;
}

export class TopologySimulation {
  nodes = new Map<string, SimNode>();
  edges: SimEdge[] = [];
  private layoutSeed = new Map<string, number>();

  sync(devices: Device[], edges: Edge[]) {
    const now = Date.now();
    const alive = new Set<string>();
    const gw = devices.find((d) => d.isGateway);
    const local = devices.find((d) => d.isLocal);

    devices.forEach((d, i) => {
      alive.add(d.id);
      let n = this.nodes.get(d.id);
      if (!n) {
        const golden = 2.399963229728653;
        const seed = this.layoutSeed.get(d.id) ?? (i * golden + 0.6);
        this.layoutSeed.set(d.id, seed);
        const orbit = d.isGateway ? 0
          : d.isLocal ? 130
          : 210 + (hash(d.id) % 145);
        const angle = d.isGateway ? 0 : seed;
        n = {
          id: d.id,
          device: d,
          x: Math.cos(angle) * orbit,
          y: Math.sin(angle) * orbit,
          vx: 0, vy: 0,
          radius: d.isGateway ? 34 : d.isLocal ? 24 : 18 + Math.min(8, d.connections.length * 1.5),
          orbit,
          angle,
          pinned: false,
          bornAt: now,
        };
        this.nodes.set(d.id, n);
      } else {
        n.device = d;
        n.radius = d.isGateway ? 34 : d.isLocal ? 24 : 18 + Math.min(8, d.connections.length * 1.5);
        if (d.isGateway) { n.orbit = 0; n.x *= 0.85; n.y *= 0.85; }
      }
    });

    for (const id of Array.from(this.nodes.keys())) {
      if (!alive.has(id)) this.nodes.delete(id);
    }

    this.edges = edges
      .filter((e) => this.nodes.has(e.source) && this.nodes.has(e.target))
      .map((e) => ({ source: e.source, target: e.target, weight: Math.min(1, Math.log10(1 + e.rate) / 6) }));

    // Anchor gateway at origin and local device near inner ring
    const gwNode = gw ? this.nodes.get(gw.id) : undefined;
    if (gwNode) { gwNode.x = 0; gwNode.y = 0; gwNode.vx = 0; gwNode.vy = 0; }
    const localNode = local ? this.nodes.get(local.id) : undefined;
    if (localNode && localNode.orbit === 130) {
      const targetAngle = localNode.angle;
      localNode.orbit = 145;
      localNode.x += (Math.cos(targetAngle) * 145 - localNode.x) * 0.06;
      localNode.y += (Math.sin(targetAngle) * 145 - localNode.y) * 0.06;
    }
  }

  step(dt = 1) {
    const list = Array.from(this.nodes.values());
    const gw = list.find((n) => n.device.isGateway);

    for (const n of list) {
      if (n.pinned || n.device.isGateway) continue;
      // Radial orbit anchor
      const dist = Math.hypot(n.x, n.y) || 0.001;
      const radialError = n.orbit - dist;
      const ax = (n.x / dist) * radialError * 0.012;
      const ay = (n.y / dist) * radialError * 0.012;
      // Gentle tangential drift
      n.vx += ax - (n.y / dist) * 0.012 + (Math.cos(n.angle) * 0.008);
      n.vy += ay + (n.x / dist) * 0.012 + (Math.sin(n.angle) * 0.008);
    }

    // Pairwise repulsion + collision
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = 0.5; dy = 0.5; d2 = 0.5; }
        const d = Math.sqrt(d2);
        const minD = a.radius + b.radius + 52;
        const rep = 9000 / d2;
        const fx = (dx / d) * rep;
        const fy = (dy / d) * rep;
        if (!a.pinned && !a.device.isGateway) { a.vx -= fx * dt; a.vy -= fy * dt; }
        if (!b.pinned && !b.device.isGateway) { b.vx += fx * dt; b.vy += fy * dt; }
        if (d < minD) {
          const push = (minD - d) * 0.16;
          if (!a.pinned && !a.device.isGateway) { a.vx -= (dx / d) * push; a.vy -= (dy / d) * push; }
          if (!b.pinned && !b.device.isGateway) { b.vx += (dx / d) * push; b.vy += (dy / d) * push; }
        }
      }
    }

    // Edge springs (very soft, keeps conversational topology legible)
    for (const e of this.edges) {
      const a = this.nodes.get(e.source);
      const b = this.nodes.get(e.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const desired = (a.orbit + b.orbit) * 0.85 + 40;
      const f = (d - desired) * (0.002 + e.weight * 0.002);
      if (!a.pinned && !a.device.isGateway) { a.vx += (dx / d) * f; a.vy += (dy / d) * f; }
      if (!b.pinned && !b.device.isGateway) { b.vx -= (dx / d) * f; b.vy -= (dy / d) * f; }
    }

    for (const n of list) {
      if (n.pinned || n.device.isGateway) continue;
      n.vx *= 0.86;
      n.vy *= 0.86;
      const speed = Math.hypot(n.vx, n.vy);
      if (speed > 6) { n.vx = (n.vx / speed) * 6; n.vy = (n.vy / speed) * 6; }
      n.x += n.vx * dt;
      n.y += n.vy * dt;
    }
    if (gw) { gw.x = 0; gw.y = 0; }
  }

  warmup(steps = 90) {
    for (let i = 0; i < steps; i++) this.step(1);
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 1000;
}
