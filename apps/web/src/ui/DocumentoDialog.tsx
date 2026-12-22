// Visor de los documentos de una corrida: la spec de Tiffanni, el diseño de Carolina (con sus
// pantallas de Stitch) y el plan técnico de Asley. Se abre desde la tarjeta "Aprobar spec" y desde el
// brief. El Markdown se muestra con formato simple (títulos, listas, negritas y código), sin
// dependencias, y cada documento se descarga en .md.
import { useState, type ReactNode } from 'react';
import { Download, FileText, Image as ImagenIcono, ListTree } from 'lucide-react';
import type { Corrida } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { numeroCorrida } from '@/carriles';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';

type Pestana = 'spec' | 'diseno' | 'plan';
const PESTANAS: { id: Pestana; texto: string; icono: typeof FileText }[] = [
  { id: 'spec', texto: 'Spec', icono: FileText },
  { id: 'diseno', texto: 'Diseño', icono: ImagenIcono },
  { id: 'plan', texto: 'Plan técnico', icono: ListTree },
];

/** Negritas y código dentro de una línea. */
function enLinea(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((parte, i) =>
    parte.startsWith('**') ? <strong key={i} className="font-semibold text-neutral-50">{parte.slice(2, -2)}</strong>
      : parte.startsWith('`') ? <code key={i} className="rounded bg-white/10 px-1 text-[11.5px]">{parte.slice(1, -1)}</code>
      : parte);
}

/** Markdown simple: títulos, listas con viñeta o número, bloques de código y párrafos. */
export function MarkdownSimple({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  const lineas = texto.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!l.trim()) continue;
    if (l.trim().startsWith('```')) {
      const codigo: string[] = [];
      for (i++; i < lineas.length && !lineas[i].trim().startsWith('```'); i++) codigo.push(lineas[i]);
      bloques.push(<pre key={i} className="overflow-x-auto rounded-md bg-black/40 p-2 text-[11.5px] text-neutral-200">{codigo.join('\n')}</pre>);
      continue;
    }
    const titulo = /^(#{1,4})\s+(.*)$/.exec(l);
    if (titulo) {
      const nivel = titulo[1].length;
      bloques.push(<div key={i} className={cn('font-bold text-neutral-50', nivel <= 2 ? 'mt-3 text-[14px]' : 'mt-2 text-[13px]')}>{enLinea(titulo[2])}</div>);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const items: { texto: string; sangria: number }[] = [];
      const numerada = /^\s*\d+\./.test(l);
      for (; i < lineas.length && /^\s*([-*]|\d+\.)\s+/.test(lineas[i]); i++) {
        items.push({ texto: lineas[i].replace(/^\s*([-*]|\d+\.)\s+/, ''), sangria: lineas[i].search(/\S/) });
      }
      i--;
      const Lista = numerada ? 'ol' : 'ul';
      bloques.push(
        <Lista key={i} className={cn('space-y-0.5 pl-5', numerada ? 'list-decimal' : 'list-disc')}>
          {items.map((it, j) => <li key={j} style={{ marginLeft: it.sangria * 6 }}>{enLinea(it.texto)}</li>)}
        </Lista>,
      );
      continue;
    }
    bloques.push(<p key={i}>{enLinea(l)}</p>);
  }
  return <div className="space-y-1.5 text-[12.5px] leading-relaxed text-neutral-300">{bloques}</div>;
}

/** El Markdown que se descarga de cada pestaña. */
function markdownDe(c: Corrida, pestana: Pestana): string {
  if (pestana === 'spec') return c.spec ?? '';
  if (pestana === 'plan') return c.plan ?? '';
  const pantallas = c.pantallas?.length ? `\n\n## Pantallas de Stitch\n\n${c.pantallas.map((s) => `- ${s.titulo} (${s.archivo})`).join('\n')}\n` : '';
  return `${c.diseno ?? ''}${pantallas}`;
}

function descargar(nombre: string, texto: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function DocumentoDialog() {
  const id = useUi((s) => s.documentoAbierto);
  const c = useMundo((s) => s.corridas.find((x) => x.id === id));
  const peticion = useMundo((s) => s.peticiones.find((p) => p.id === c?.peticionId));
  const [pestana, setPestana] = useState<Pestana>('spec');
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const cerrar = () => { useUi.getState().abrirDocumento(null); setAmpliada(null); };
  const disponibles = c ? PESTANAS.filter((p) => markdownDe(c, p.id).trim()) : [];
  const actual = disponibles.some((p) => p.id === pestana) ? pestana : disponibles[0]?.id ?? 'spec';
  const texto = c ? markdownDe(c, actual) : '';

  return (
    <Dialog open={!!c} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark max-h-[88vh] max-w-[860px] overflow-hidden border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[860px]">
        {c && (
          <div className="flex min-h-0 flex-col gap-3">
            <DialogHeader>
              <DialogTitle className="line-clamp-2 text-[16px]" title={peticion?.texto}>Corrida {numeroCorrida(c.id)}{peticion ? `: «${peticion.texto}»` : ''}</DialogTitle>
              <DialogDescription className="text-neutral-400">
                La spec de Tiffanni, el diseño de Carolina y el plan de Asley, a medida que existen.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-1 border-b border-white/10 pb-2">
              {disponibles.map(({ id: p, texto: t0, icono: Icono }) => {
                const t = p === 'spec' && c.carrilId === 'correccion' ? 'Error documentado' : t0;
                return (
                <button key={p} onClick={() => setPestana(p)}
                  className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold', actual === p ? 'bg-white text-neutral-900' : 'text-neutral-400 hover:bg-white/10 hover:text-white')}>
                  <Icono className="size-3.5" /> {t}
                </button>
                );
              })}
              {texto.trim() && (
                <Button size="sm" variant="ghost" className="ml-auto h-7 text-[11px] text-neutral-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white"
                  onClick={() => descargar(`corrida-${c.id.replace(/^c-/, '')}-${actual}.md`, texto)}>
                  <Download /> Descargar .md
                </Button>
              )}
            </div>

            <div className="min-h-0 overflow-y-auto pr-1" style={{ maxHeight: 'calc(88vh - 170px)' }}>
              {!disponibles.length && <p className="text-[12px] text-neutral-400">Todavía no hay documentos: {c.carrilId === 'correccion' ? 'el error documentado llega cuando Martín termina su paso.' : 'la spec llega cuando Tiffanni termina su paso.'}</p>}
              {actual === 'diseno' && c.pantallas && c.pantallas.length > 0 && (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  {c.pantallas.map((s) => {
                    const src = `/api/corridas/${c.id}/pantallas/${s.archivo}`;
                    return (
                      <button key={s.archivo} onClick={() => setAmpliada(src)} className="overflow-hidden rounded-lg bg-black/30 text-left ring-1 ring-white/10 hover:ring-white/30">
                        <img src={src} alt={`Pantalla de Stitch: ${s.titulo}`} className="aspect-[5/4] w-full object-cover object-top" />
                        <div className="px-2 py-1 text-[11px] font-semibold text-neutral-200">{s.titulo}</div>
                      </button>
                    );
                  })}
                </div>
              )}
              {actual === 'diseno' && c.pantallas && c.pantallas.length > 0 && (
                <p className="mb-2 text-[10.5px] text-neutral-500">Las pantallas son una referencia visual generada en Stitch: los textos de relleno no son contenido final.</p>
              )}
              {texto.trim() && <MarkdownSimple texto={actual === 'diseno' ? c.diseno ?? '' : texto} />}
            </div>

            {ampliada && (
              <button className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-6" onClick={() => setAmpliada(null)} aria-label="Cerrar la imagen ampliada">
                <img src={ampliada} alt="Pantalla ampliada" className="max-h-full max-w-full rounded-lg" />
              </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
