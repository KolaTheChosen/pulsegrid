export function HudFrame() {
  return (
    <div className="absolute inset-0 pointer-events-none z-30">
      <div className="hud-corner hud-tl top-2 left-2" />
      <div className="hud-corner hud-tr top-2 right-2" />
      <div className="hud-corner hud-bl bottom-2 left-2" />
      <div className="hud-corner hud-br bottom-2 right-2" />
      <div className="absolute top-1/2 left-2 w-[1px] h-8 -translate-y-1/2 bg-signal/25" />
      <div className="absolute top-1/2 right-2 w-[1px] h-8 -translate-y-1/2 bg-signal/25" />
    </div>
  );
}
