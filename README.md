# PULSEGRID

**Live network topology and traffic intelligence instrument.** A local-first Electron desktop app that turns your real LAN into a living, animated topology map — no cloud, no agents, no drivers required to start.

![PULSEGRID](assets/icon.png)

## What it does

- **Live Topology Canvas** — a force-directed, GPU-composited 60fps map of your network. The default gateway anchors the center as a luminous "sun" node; each device gets a custom glyph, activity halo, status beacon, and animated packet particles flowing along curved conduits (color = protocol, velocity = throughput).
- **Spectrum Dock** — rolling 90-second RX/TX area chart, live protocol donut, and a spring-reordering top-talkers race.
- **Device Inspector** — hostname, MAC + vendor OUI lookup, estimated live throughput, identity grid, active flows, plus **Ping**, **TCP port scan**, **Pin**, and **Trace** actions.
- **Anomaly Radar** — sonar-ripple alerts with toasts for new devices, bandwidth spikes, newly opened ports, and new external connections.
- **Time-Travel Replay** — snapshots are recorded every 1.5s and persisted locally; scrub or play back the last 15 minutes of topology evolution.
- **Command Palette** (`Ctrl+K`) — jump to any device, export snapshots, toggle modes.

## Design language — "Obsidian Telemetry"

Deep obsidian canvas, hairline grids, parallax wireframe field, grain, scan sweep, HUD corner ticks, luminous signal cyan / nominal lime / warning amber / critical rose. Motion is spring-driven with Framer Motion and rAF Canvas; `prefers-reduced-motion` freezes ambient loops while preserving state clarity.

## Data sources & honesty

On Windows the discovery engine reads OS APIs (no admin rights required):

| Source | Provides |
|---|---|
| `Get-NetNeighbor` / `arp -a` | IP ↔ MAC, reachability |
| `Get-NetAdapter` + `Get-NetAdapterStatistics` | Interfaces, link speed, **exact byte counters** |
| `Get-NetTCPConnection` / `Get-NetUDPEndpoint` + `Get-Process` | Active flows, listening ports, owning processes |
| `Get-NetIPAddress` / `Get-NetRoute` | Local subnet, default gateway |
| mDNS (UDP 5353) + reverse DNS | Device hostnames |
| Bundled OUI table | MAC vendor resolution |

**Interface totals are exact.** Per-device rates are estimated by weighting exact interface byte deltas across observed active flows; the UI labels this explicitly. Optional Npcap detection is reported in the capture status pill.

Snapshots and settings stay in Electron's `userData` directory on your machine. No telemetry leaves your computer.

## Install & run

```bash
npm install
npm run dev        # Vite renderer + Electron main
```

Production build:

```bash
npm run build
npm start
```

## Shortcuts

| Key | Action |
|---|---|
| `Ctrl+K` | Command palette |
| `R` | Toggle time-travel replay |
| `F` | Toggle focus mode |
| `D` | Toggle spectrum dock |
| `Esc` | Close palette / inspector / radar |
| Wheel / Drag | Zoom / pan canvas |
| Click node | Inspect + fly camera |
| Drag node | Pin position (double-click to unpin) |
| Double-click canvas | Recenter camera |

## Stack

Electron 33 · React 18 · TypeScript · Vite 5 · Tailwind CSS · Framer Motion · Canvas 2D · systeminformation

## Author

Created by [KolaTheChosen](https://github.com/KolaTheChosen) (Kolawole Joseph). MIT License.
