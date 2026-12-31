import { useEffect, useRef } from 'react';
import { useApp } from '../store/networkStore';

export function BackgroundField() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useApp((s) => s.reducedMotion);

  useEffect(() => {
    if (reduced || !ref.current) return;
    const el = ref.current;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * -22;
      ty = (e.clientY / window.innerHeight - 0.5) * -22;
    };
    const loop = () => {
      cx += (tx - cx) * 0.05;
      cy += (ty - cy) * 0.05;
      el.style.transform = `translate3d(${cx}px, ${cy}px, 0) scale(1.04)`;
      raf = requestAnimationFrame(loop);
    };
    window.addEventListener('pointermove', onMove);
    raf = requestAnimationFrame(loop);
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, [reduced]);

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <div ref={ref} className="absolute -inset-8 field-grid field-glow" />
      {!reduced && <div className="absolute inset-x-0 top-0 scan-sweep" />}
      <div className="absolute inset-0 noise" />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 42%, rgba(4,6,11,0.75) 100%)' }} />
    </div>
  );
}
