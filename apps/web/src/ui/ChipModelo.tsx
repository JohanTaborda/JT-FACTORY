// Chip del modelo de IA de un personaje: Sonnet, Haiku, Sin IA (empleados) o Tú.
import type { PersonajeMundo } from '@/store/mundo';

export const CHIPS = {
  sonnet: { texto: 'Sonnet', clase: 'bg-blue-500 text-white', punto: 'bg-blue-500' },
  haiku: { texto: 'Haiku', clase: 'bg-emerald-500 text-white', punto: 'bg-emerald-500' },
  sinIA: { texto: 'Sin IA', clase: 'bg-neutral-400 text-white', punto: 'bg-neutral-400' },
  tu: { texto: 'Tú', clase: 'bg-amber-400 text-neutral-900', punto: 'bg-amber-400' },
} as const;

export function tipoChip(p: PersonajeMundo): keyof typeof CHIPS {
  if (p.tipo === 'gerente') return 'tu';
  if ('modeloIA' in p) return p.modeloIA.includes('haiku') ? 'haiku' : 'sonnet';
  return 'sinIA';
}

export function ChipModelo({ personaje, className = '' }: { personaje: PersonajeMundo; className?: string }) {
  const chip = CHIPS[tipoChip(personaje)];
  return <span className={`rounded-full px-1.5 py-px text-[9px] font-bold leading-tight ${chip.clase} ${className}`}>{chip.texto}</span>;
}
