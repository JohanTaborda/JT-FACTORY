// Retrato pequeño de una figura de bloques, hecho con CSS a partir de su apariencia.
import type { Apariencia } from '@jt/shared';

export function Avatar({ a, tam = 40 }: { a: Apariencia; tam?: number }) {
  const conCabello = a.cabello !== 'calvo';
  return (
    <div className="relative shrink-0 overflow-hidden rounded-lg bg-neutral-800 ring-1 ring-white/10" style={{ width: tam, height: tam }}>
      {/* Torso */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-md" style={{ width: tam * 0.7, height: tam * 0.26, background: a.torso }} />
      {/* Cabeza */}
      <div className="absolute left-1/2 -translate-x-1/2 rounded-md" style={{ top: tam * 0.2, width: tam * 0.5, height: tam * 0.48, background: a.piel }}>
        <span className="absolute rounded-full bg-neutral-900" style={{ left: '28%', top: '45%', width: tam * 0.06, height: tam * 0.06 }} />
        <span className="absolute rounded-full bg-neutral-900" style={{ right: '28%', top: '45%', width: tam * 0.06, height: tam * 0.06 }} />
        <span className="absolute left-1/2 -translate-x-1/2 rounded-b-full border-b-2 border-neutral-900" style={{ top: '62%', width: tam * 0.14, height: tam * 0.06 }} />
        {a.accesorio === 'lentes' && (
          <span className="absolute left-1/2 -translate-x-1/2 rounded-sm border border-neutral-900" style={{ top: '38%', width: tam * 0.34, height: tam * 0.1 }} />
        )}
      </div>
      {/* Cabello o gorro */}
      {conCabello && (
        <div className="absolute left-1/2 -translate-x-1/2 rounded-t-md" style={{ top: tam * 0.14, width: tam * (a.cabello === 'gorra' ? 0.56 : 0.54), height: tam * 0.14, background: a.colorCabello }} />
      )}
      {a.cabello === 'largo' && (
        <>
          <div className="absolute rounded-b-sm" style={{ top: tam * 0.2, left: tam * 0.23, width: tam * 0.06, height: tam * 0.36, background: a.colorCabello }} />
          <div className="absolute rounded-b-sm" style={{ top: tam * 0.2, right: tam * 0.23, width: tam * 0.06, height: tam * 0.36, background: a.colorCabello }} />
        </>
      )}
      {a.cabello === 'moño' && (
        <div className="absolute left-1/2 -translate-x-1/2 rounded-full" style={{ top: tam * 0.04, width: tam * 0.18, height: tam * 0.14, background: a.colorCabello }} />
      )}
      {a.cabello === 'gorra' && (
        <div className="absolute rounded-sm" style={{ top: tam * 0.24, left: tam * 0.5, width: tam * 0.3, height: tam * 0.05, background: a.colorCabello }} />
      )}
    </div>
  );
}
