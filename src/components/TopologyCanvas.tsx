import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Crosshair, Minus, Plus, Scan, Target } from 'lucide-react';
import { TopologySimulation, type SimNode } from '../lib/force';
import { deviceLabel, formatRate, KIND_COLOR, PROTOCOL_COLOR } from '../lib/format';
import { store, useApp } from '../store/networkStore';
import type { Device, DeviceKind, Edge, TopologySnapshot } from '../types';

interface Particle { edgeId: string; t: number; speed: number; color: string; size: number }
interface Ripple { x: number; y: number; born: number; color: string; maxR: number }
interface Camera { x: number; y: number; scale: number; targetScale: number; vx: number; vy: number; userPanUntil: number }

const PROTOCOLS: Array<{ k: keyof typeof PROTOCOL_COLOR; label: string }> = [
  { k: 'tcp', label: 'TCP' }, { k: 'dns', label: 'DNS' }, { k: 'udp', label: 'UDP' }, { k: 'mdns', label: 'mDNS' },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

function edgeGeometry(a: SimNode, b: SimNode, edge: Edge) {
  const h = hash(edge.id);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const sign = h % 2 === 0 ? 1 : -1;
  const bend = sign * Math.min(58, d * 0.16 + (h % 18));
  const cx = (a.x + b.x) / 2 - (dy / d) * bend;
  const cy = (a.y + b.y) / 2 + (dx / d) * bend;
  return { cx, cy };
}

function bezierPoint(a: SimNode, b: SimNode, cx: number, cy: number, t: number) {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * cx + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * cy + t * t * b.y,
  };
}

function drawGlyph(ctx: CanvasRenderingContext2D, kind: DeviceKind, x: number, y: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = r * 0.48;

  switch (kind) {
    case 'gateway': {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6);
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, s * 0.34, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * s * 1.15, y + Math.sin(a) * s * 1.15);
        ctx.lineTo(x + Math.cos(a) * s * 1.7, y + Math.sin(a) * s * 1.7);
        ctx.stroke();
      }
      break;
    }
    case 'router': {
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(x, y + s * 0.5, s * (0.45 * i), Math.PI * 1.2, Math.PI * 1.8);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x, y + s * 0.6, s * 0.2, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'computer': {
      ctx.strokeRect(x - s, y - s * 0.72, s * 2, s * 1.35);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.45, y + s * 0.9); ctx.lineTo(x + s * 0.45, y + s * 0.9);
      ctx.moveTo(x, y + s * 0.63); ctx.lineTo(x, y + s * 0.9);
      ctx.stroke();
      break;
    }
    case 'server': {
      for (let i = -1; i <= 1; i++) {
        ctx.strokeRect(x - s * 0.9, y + i * s * 0.6 - s * 0.22, s * 1.8, s * 0.44);
        ctx.beginPath(); ctx.arc(x - s * 0.55, y + i * s * 0.6, s * 0.08, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'phone': {
      ctx.beginPath();
      ctx.roundRect(x - s * 0.48, y - s, s * 0.96, s * 2, s * 0.22);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y + s * 0.66, s * 0.08, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'tablet': {
      ctx.beginPath();
      ctx.roundRect(x - s * 0.78, y - s * 0.92, s * 1.56, s * 1.84, s * 0.18);
      ctx.stroke();
      break;
    }
    case 'camera': {
      ctx.beginPath(); ctx.arc(x, y, s * 0.78, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, s * 0.36, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + s * 0.58, y - s * 0.58, s * 0.14, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'printer': {
      ctx.strokeRect(x - s * 0.85, y - s * 0.25, s * 1.7, s * 0.9);
      ctx.strokeRect(x - s * 0.55, y - s * 0.95, s * 1.1, s * 0.7);
      ctx.fillRect(x + s * 0.45, y + s * 0.02, s * 0.18, s * 0.18);
      break;
    }
    case 'iot': {
      ctx.strokeRect(x - s * 0.62, y - s * 0.62, s * 1.24, s * 1.24);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(x + i * s * 0.44, y - s * 1.05); ctx.lineTo(x + i * s * 0.44, y - s * 0.62);
        ctx.moveTo(x + i * s * 0.44, y + s * 0.62); ctx.lineTo(x + i * s * 0.44, y + s * 1.05);
        ctx.moveTo(x - s * 1.05, y + i * s * 0.44); ctx.lineTo(x - s * 0.62, y + i * s * 0.44);
        ctx.moveTo(x + s * 0.62, y + i * s * 0.44); ctx.lineTo(x + s * 1.05, y + i * s * 0.44);
        ctx.stroke();
      }
      break;
    }
    case 'media': {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.45, y - s * 0.8);
      ctx.lineTo(x + s * 0.8, y);
      ctx.lineTo(x - s * 0.45, y + s * 0.8);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    default: {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 6;
        const px = x + Math.cos(a) * s * 0.92;
        const py = y + Math.sin(a) * s * 0.92;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, s * 0.15, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

export function TopologyCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const simRef = useRef(new TopologySimulation());
  const camRef = useRef<Camera>({ x: 0, y: 0, scale: 1, targetScale: 1, vx: 0, vy: 0, userPanUntil: 0 });
  const particlesRef = useRef<Particle[]>([]);
  const ripplesRef = useRef<Ripple[]>([]);
  const spawnRef = useRef<Map<string, number>>(new Map());
  const lastSnapRef = useRef<TopologySnapshot | null>(null);
  const lastFocusRef = useRef<string | null>(null);
  const lastAnomalyCountRef = useRef(0);
  const pointerRef = useRef({
    sx: 0, sy: 0, wx: 0, wy: 0,
    down: false, moved: false,
    mode: 'none' as 'none' | 'pan' | 'node',
    nodeId: null as string | null,
    startX: 0, startY: 0,
  });

  const [tooltip, setTooltip] = useState<{ d: Device; x: number; y: number } | null>(null);
  const reducedMotion = useApp((s) => s.reducedMotion);
  const focusMode = useApp((s) => s.focusMode);
  const selectedId = useApp((s) => s.selectedId);
  const replayIndex = useApp((s) => s.replayIndex);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let prevTime = performance.now();

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const render = (now: number) => {
      const dt = Math.min(48, now - prevTime);
      prevTime = now;
      const st = store.state;
      const snap = st.replayIndex !== null
        ? st.history[Math.min(st.replayIndex, st.history.length - 1)] || st.snapshot
        : st.snapshot;

      if (snap && snap !== lastSnapRef.current) {
        simRef.current.sync(snap.devices, snap.edges);
        lastSnapRef.current = snap;
      }
      if (!reducedMotion) simRef.current.step(dt / 16.67);

      // Fly camera to focused node
      if (st.focusId && st.focusId !== lastFocusRef.current) {
        ripplesRef.current.push({
          x: simRef.current.nodes.get(st.focusId)?.x || 0,
          y: simRef.current.nodes.get(st.focusId)?.y || 0,
          born: now, color: '#3DE2FF', maxR: 150,
        });
      }
      lastFocusRef.current = st.focusId;
      const cam = camRef.current;
      if (now > cam.userPanUntil && st.focusId) {
        const target = simRef.current.nodes.get(st.focusId);
        if (target) {
          cam.x += (target.x - cam.x) * 0.065;
          cam.y += (target.y - cam.y) * 0.065;
        }
        cam.targetScale = 1.32;
      } else if (now > cam.userPanUntil && !st.focusId) {
        cam.x += (0 - cam.x) * 0.05;
        cam.y += (0 - cam.y) * 0.05;
        cam.targetScale = 1;
      }
      cam.scale += (cam.targetScale - cam.scale) * 0.09;

      const rect = wrap.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      // Background depth field
      const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.7);
      grad.addColorStop(0, 'rgba(18, 38, 58, 0.35)');
      grad.addColorStop(0.6, 'rgba(8, 13, 22, 0.15)');
      grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 - (st.dockOpen ? 26 : 0);
      const toScreen = (x: number, y: number) => ({
        x: (x - cam.x) * cam.scale + cx,
        y: (y - cam.y) * cam.scale + cy,
      });

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.x, -cam.y);

      // Subnet halos + radar sweep
      const gwNode = snap?.devices.find((d) => d.isGateway);
      if (gwNode && simRef.current.nodes.has(gwNode.id)) {
        const sweepAngle = reducedMotion ? 0.8 : (now * 0.00022) % (Math.PI * 2);
        [145, 240, 345].forEach((radius, idx) => {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(61, 226, 255, ${idx === 0 ? 0.14 : 0.075})`;
          ctx.lineWidth = 1;
          ctx.setLineDash(idx === 1 ? [4, 10] : [2, 14]);
          ctx.lineDashOffset = -sweepAngle * 40 * (idx + 1);
          ctx.stroke();
          ctx.restore();

          // Arc segment highlight rotating
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, radius, sweepAngle * (idx % 2 ? -1 : 1), sweepAngle * (idx % 2 ? -1 : 1) + 0.55);
          ctx.strokeStyle = `rgba(61, 226, 255, ${0.28 - idx * 0.06})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        });
        // Tick marks around outer orbit
        ctx.save();
        ctx.strokeStyle = 'rgba(61, 226, 255, 0.16)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 72; i++) {
          const a = (i / 72) * Math.PI * 2;
          const len = i % 6 === 0 ? 8 : 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 345, Math.sin(a) * 345);
          ctx.lineTo(Math.cos(a) * (345 + len), Math.sin(a) * (345 + len));
          ctx.stroke();
        }
        ctx.restore();
        ctx.save();
        ctx.font = '500 9px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(115, 132, 156, 0.75)';
        ctx.fillText(`SUBNET ${simRef.current.nodes.get(gwNode.id)?.device.subnet || ''}`, 12, -352);
        ctx.restore();
      }

      const activeEdges = snap?.edges || [];
      const focusId = st.focusId || st.hoveredId;
      const isDimmed = (id: string) => !!focusId && id !== focusId &&
        !activeEdges.some((e) => (e.source === focusId || e.target === focusId) && (e.source === id || e.target === id));

      // Edges
      for (const edge of activeEdges) {
        const a = simRef.current.nodes.get(edge.source);
        const b = simRef.current.nodes.get(edge.target);
        if (!a || !b) continue;
        const { cx: ex, cy: ey } = edgeGeometry(a, b, edge);
        const intensity = Math.min(1, Math.log10(1 + edge.rate) / 5.5);
        const dim = isDimmed(a.id) && isDimmed(b.id);
        const color = PROTOCOL_COLOR[edge.protocol];
        const alpha = dim ? 0.07 : 0.1 + intensity * 0.26;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(ex, ey, b.x, b.y);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 0.8 + intensity * 1.6;
        ctx.stroke();

        if (!dim && !reducedMotion) {
          ctx.setLineDash([3, 11]);
          ctx.lineDashOffset = -now * (0.012 + intensity * 0.035);
          ctx.globalAlpha = 0.18 + intensity * 0.35;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Particles
      const maxParticles = reducedMotion ? 40 : 320;
      for (const edge of activeEdges) {
        const a = simRef.current.nodes.get(edge.source);
        const b = simRef.current.nodes.get(edge.target);
        if (!a || !b) continue;
        const intensity = Math.min(1, Math.log10(1 + edge.rate) / 5.5);
        const dim = isDimmed(a.id) && isDimmed(b.id);
        if (dim) continue;
        const interval = 850 - intensity * 720;
        const last = spawnRef.current.get(edge.id) || 0;
        if (now - last > interval && particlesRef.current.length < maxParticles) {
          spawnRef.current.set(edge.id, now);
          particlesRef.current.push({
            edgeId: edge.id,
            t: 0,
            speed: (0.0003 + intensity * 0.0009) * (dt / 16.67),
            color: PROTOCOL_COLOR[edge.protocol],
            size: 1.3 + intensity * 1.4,
          });
        }
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      particlesRef.current = particlesRef.current.filter((p) => {
        p.t += p.speed;
        return p.t < 1;
      });
      for (const p of particlesRef.current) {
        const edge = activeEdges.find((e) => e.id === p.edgeId);
        if (!edge) continue;
        const a = simRef.current.nodes.get(edge.source);
        const b = simRef.current.nodes.get(edge.target);
        if (!a || !b) continue;
        const { cx: ex, cy: ey } = edgeGeometry(a, b, edge);
        const pos = bezierPoint(a, b, ex, ey, p.t);
        const tail = bezierPoint(a, b, ex, ey, Math.max(0, p.t - 0.045));
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, p.size * 0.75, 0, Math.PI * 2);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();

      // Ripples
      ripplesRef.current = ripplesRef.current.filter((r) => now - r.born < 1400);
      for (const r of ripplesRef.current) {
        const t = (now - r.born) / 1400;
        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, 12 + t * r.maxR, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = (1 - t) * 0.55;
        ctx.lineWidth = 1.5 * (1 - t) + 0.4;
        ctx.stroke();
        ctx.restore();
      }

      // Anomaly ripples
      if (st.anomalies.length > lastAnomalyCountRef.current) {
        const newest = st.anomalies[0];
        if (newest) {
          const n = newest.deviceId ? simRef.current.nodes.get(newest.deviceId) : null;
          ripplesRef.current.push({
            x: n?.x || 0,
            y: n?.y || 0,
            born: now,
            color: newest.severity === 'critical' ? '#FF5C7A' : newest.severity === 'warn' ? '#FFB84D' : '#3DE2FF',
            maxR: n ? 180 : 340,
          });
        }
      }
      lastAnomalyCountRef.current = st.anomalies.length;

      // Nodes
      for (const n of simRef.current.nodes.values()) {
        const d = n.device;
        const color = KIND_COLOR[d.kind];
        const dim = isDimmed(n.id);
        const isSel = st.selectedId === n.id;
        const isHov = st.hoveredId === n.id;
        const activity = Math.min(1, Math.log10(1 + d.rxRate + d.txRate) / 5.5);
        const alpha = dim ? 0.34 : 1;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Outer halo
        const halo = ctx.createRadialGradient(n.x, n.y, 2, n.x, n.y, n.radius * (2.6 + activity));
        halo.addColorStop(0, `${color}33`);
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.radius * (2.6 + activity), 0, Math.PI * 2); ctx.fill();

        // Activity ring
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 7 + activity * 7, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * (0.12 + activity * 0.28);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = alpha;

        // Rotating dashed ring for gateway / selected
        if (d.isGateway || isSel || isHov) {
          ctx.save();
          ctx.translate(n.x, n.y);
          ctx.rotate(reducedMotion ? 0 : now * (d.isGateway ? 0.0003 : -0.0005));
          ctx.beginPath();
          ctx.arc(0, 0, n.radius + 13, 0, Math.PI * 2);
          ctx.strokeStyle = isSel ? '#3DE2FF' : color;
          ctx.globalAlpha = alpha * 0.65;
          ctx.lineWidth = 1.2;
          ctx.setLineDash(d.isGateway ? [14, 8, 3, 8] : [6, 6]);
          ctx.stroke();
          ctx.restore();
        }

        // Core disc
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fillStyle = d.isGateway ? 'rgba(8, 26, 40, 0.96)' : 'rgba(10, 17, 28, 0.94)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * (isSel || isHov ? 0.95 : 0.62);
        ctx.lineWidth = isSel ? 2 : 1.3;
        ctx.stroke();
        ctx.globalAlpha = alpha;

        drawGlyph(ctx, d.kind, n.x, n.y, n.radius, color);

        // Status beacon
        const beacon = d.state === 'stale' ? '#FFB84D' : '#A6FF6B';
        ctx.beginPath();
        ctx.arc(n.x + n.radius * 0.72, n.y - n.radius * 0.72, 3, 0, Math.PI * 2);
        ctx.fillStyle = beacon;
        ctx.fill();

        // Label
        const label = deviceLabel(d);
        ctx.font = `${isSel || isHov ? '600' : '500'} 10.5px "JetBrains Mono", Consolas, monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = isSel || isHov ? '#E6F1FF' : 'rgba(213, 230, 248, 0.8)';
        ctx.fillText(label.slice(0, 22), n.x, n.y + n.radius + 23);
        ctx.font = '400 9px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(115, 132, 156, 0.85)';
        ctx.fillText(d.ip, n.x, n.y + n.radius + 35);

        ctx.restore();
      }

      ctx.restore();

      // Ambient dust motes (screen space)
      if (!reducedMotion) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 26; i++) {
          const px = ((hash(`dust${i}`) % 1000) / 1000) * w + Math.sin(now * 0.0002 + i) * 18;
          const py = ((hash(`dusty${i}`) % 1000) / 1000) * h + Math.cos(now * 0.00017 + i) * 14;
          ctx.fillStyle = 'rgba(61, 226, 255, 0.18)';
          ctx.beginPath(); ctx.arc(px, py, 0.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    const toWorld = (sx: number, sy: number) => {
      const rect = wrap.getBoundingClientRect();
      const cam = camRef.current;
      return {
        x: (sx - rect.left - rect.width / 2) / cam.scale + cam.x,
        y: (sy - rect.top - (rect.height / 2 - (store.state.dockOpen ? 26 : 0))) / cam.scale + cam.y,
      };
    };
    const hitTest = (wx: number, wy: number): SimNode | null => {
      let best: SimNode | null = null;
      let bestD = Infinity;
      for (const n of simRef.current.nodes.values()) {
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d < n.radius + 14 && d < bestD) { best = n; bestD = d; }
      }
      return best;
    };

    const onDown = (e: PointerEvent) => {
      const p = pointerRef.current;
      const wpt = toWorld(e.clientX, e.clientY);
      const hit = hitTest(wpt.x, wpt.y);
      p.down = true;
      p.moved = false;
      p.startX = e.clientX;
      p.startY = e.clientY;
      p.mode = hit && !hit.device.isGateway ? 'node' : 'pan';
      p.nodeId = hit?.id || null;
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const p = pointerRef.current;
      const rect = wrap.getBoundingClientRect();
      p.sx = e.clientX - rect.left;
      p.sy = e.clientY - rect.top;
      const wpt = toWorld(e.clientX, e.clientY);
      p.wx = wpt.x; p.wy = wpt.y;
      const cam = camRef.current;

      if (p.down) {
        const dx = e.clientX - p.startX;
        const dy = e.clientY - p.startY;
        if (Math.hypot(dx, dy) > 4) p.moved = true;
        if (p.mode === 'node' && p.nodeId && p.moved) {
          const n = simRef.current.nodes.get(p.nodeId);
          if (n) { n.x = wpt.x; n.y = wpt.y; n.vx = 0; n.vy = 0; n.pinned = true; }
        } else if (p.mode === 'pan') {
          cam.x -= (e.movementX || 0) / cam.scale;
          cam.y -= (e.movementY || 0) / cam.scale;
          cam.vx = -(e.movementX || 0) / cam.scale;
          cam.vy = -(e.movementY || 0) / cam.scale;
          cam.userPanUntil = performance.now() + 1800;
        }
        setTooltip(null);
        return;
      }

      const hit = hitTest(wpt.x, wpt.y);
      const id = hit?.id || null;
      if (store.state.hoveredId !== id) store.set({ hoveredId: id });
      canvas.style.cursor = id ? 'pointer' : 'grab';
      if (hit) {
        setTooltip({ d: hit.device, x: p.sx, y: p.sy });
      } else setTooltip(null);
    };
    const onUp = (e: PointerEvent) => {
      const p = pointerRef.current;
      if (!p.down) return;
      p.down = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!p.moved) {
        const wpt = toWorld(e.clientX, e.clientY);
        const hit = hitTest(wpt.x, wpt.y);
        if (hit) {
          store.select(hit.id, true);
        } else {
          store.select(null, false);
          store.resetCamera();
        }
      }
      p.mode = 'none';
      p.nodeId = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cam = camRef.current;
      const factor = e.deltaY < 0 ? 1.11 : 0.9;
      cam.targetScale = Math.max(0.45, Math.min(2.6, cam.targetScale * factor));
      cam.userPanUntil = performance.now() + 1200;
    };
    const onDouble = (e: MouseEvent) => {
      const wpt = toWorld(e.clientX, e.clientY);
      const hit = hitTest(wpt.x, wpt.y);
      if (hit && hit.pinned) {
        hit.pinned = false;
        ripplesRef.current.push({ x: hit.x, y: hit.y, born: performance.now(), color: '#A6FF6B', maxR: 80 });
      } else {
        store.resetCamera();
        store.select(null, false);
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDouble);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDouble);
    };
  }, [reducedMotion]);

  const zoom = (f: number) => {
    camRef.current.targetScale = Math.max(0.45, Math.min(2.6, camRef.current.targetScale * f));
    camRef.current.userPanUntil = performance.now() + 1500;
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Protocol legend */}
      <div className="absolute bottom-4 left-5 flex flex-col gap-2 pointer-events-none">
        <div className="flex items-center gap-3 glass-subtle rounded-md px-3 py-1.5">
          {PROTOCOLS.map((p) => (
            <div key={p.k} className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: PROTOCOL_COLOR[p.k], boxShadow: `0 0 8px ${PROTOCOL_COLOR[p.k]}` }} />
              <span className="label !tracking-[0.1em] !text-[9px]">{p.label}</span>
            </div>
          ))}
        </div>
        <span className="label !text-[8px] !tracking-[0.08em] opacity-60">
          INTERFACE TOTALS EXACT · PER-DEVICE RATES FLOW-ESTIMATED
        </span>
      </div>

      {/* Camera controls */}
      <div className="absolute bottom-4 right-5 flex items-center gap-1.5 no-drag">
        {[
          { icon: Plus, title: 'Zoom in', fn: () => zoom(1.2) },
          { icon: Minus, title: 'Zoom out', fn: () => zoom(0.83) },
          { icon: Crosshair, title: 'Recenter', fn: () => { store.resetCamera(); store.select(null, false); } },
          { icon: Target, title: 'Focus mode', fn: () => store.set({ focusMode: !focusMode }) },
        ].map((b) => (
          <motion.button
            key={b.title}
            title={b.title}
            whileHover={{ scale: 1.08, borderColor: 'rgba(61,226,255,0.5)' }}
            whileTap={{ scale: 0.94 }}
            onClick={b.fn}
            className={`glass-subtle w-8 h-8 rounded-md flex items-center justify-center transition-colors ${focusMode && b.title === 'Focus mode' ? '!border-signal/60 text-signal' : 'text-muted hover:text-ink'}`}
          >
            <b.icon size={14} />
          </motion.button>
        ))}
      </div>

      {/* Focus mode indicator */}
      <AnimatePresence>
        {focusMode && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="absolute top-4 left-1/2 -translate-x-1/2 glass rounded-full px-3 py-1 flex items-center gap-2 !border-signal/50"
          >
            <Scan size={12} className="text-signal" />
            <span className="label !text-signal">FOCUS MODE · HOVER TO ISOLATE</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hover tooltip */}
      <AnimatePresence>
        {tooltip && !selectedId && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            style={{ left: Math.min(tooltip.x + 18, (wrapRef.current?.clientWidth || 1200) - 240), top: Math.max(12, tooltip.y - 76) }}
            className="absolute z-20 glass rounded-lg px-3 py-2 w-56 pointer-events-none"
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-display font-semibold text-ink truncate">{deviceLabel(tooltip.d)}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-nominal pulse-dot" />
            </div>
            <div className="mono text-[10px] text-muted mt-0.5">{tooltip.d.ip} · {tooltip.d.vendor}</div>
            <div className="signal-line my-2" />
            <div className="flex items-center justify-between mono text-[10px]">
              <span className="text-nominal">↓ {formatRate(tooltip.d.rxRate)}</span>
              <span className="text-signal">↑ {formatRate(tooltip.d.txRate)}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
