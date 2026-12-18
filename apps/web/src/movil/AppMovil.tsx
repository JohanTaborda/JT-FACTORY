// Interfaz del celular (fase 12): sin escena 3D. Encabezado, la pestaña elegida con scroll
// vertical, el botón + para pedir y la barra inferior. Las pantallas (pedir, conversar…) se
// abren encima, a pantalla completa. Usa las mismas tiendas y el mismo servidor que el PC.
import { useEffect, type ReactNode } from 'react';
import { useUi } from '@/store/ui';
import { Plus } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DEMOSTRACION } from '@/net/modo';
import { prepararAvisos } from '@/net/avisos';
import { avisoSinConexion, useMundo } from '@/store/mundo';
import { BriefDialog } from '@/ui/BriefDialog';
import { ConversacionDialog } from '@/ui/ConversacionDialog';
import { DetalleContador } from '@/ui/DetalleContador';
import { DocumentoDialog } from '@/ui/DocumentoDialog';
import { Login } from '@/ui/Login';
import { Actividad } from './Actividad';
import { BarraInferior } from './BarraInferior';
import { Encabezado } from './Encabezado';
import { ChatMovil, ListaConversar } from './Conversar';
import { Corridas } from './Corridas';
import { Camara } from './Camara';
import { Decisiones } from './Decisiones';
import { Mas } from './Mas';
import { Numeros } from './Numeros';
import { useMovil, usePantalla, type PestanaMovil } from './estado';
import { Pedir } from './Pedir';
import { ProyectosMovil } from './Proyectos';

const CONTENIDO: Record<PestanaMovil, () => ReactNode> = {
  decisiones: () => <Decisiones />,
  corridas: () => <Corridas />,
  actividad: () => <Actividad />,
  numeros: () => <Numeros />,
  mas: () => <Mas />,
};

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-white/5 px-4 py-6 text-center text-[14px] text-neutral-400 ring-1 ring-white/8">{children}</p>;
}

function SinServidor() {
  const visible = useMundo((s) => !DEMOSTRACION && avisoSinConexion(s));
  if (!visible) return null;
  return (
    <div className="mx-4 mt-3 rounded-xl bg-red-500/10 px-4 py-3 text-[13.5px] text-red-200 ring-1 ring-red-400/30">
      <p className="font-semibold">No hay conexión con la fábrica</p>
      <p className="mt-0.5 text-red-200/80">Revisa que el PC esté encendido y con Tailscale. Reintentando cada pocos segundos.</p>
    </div>
  );
}

export function AppMovil() {
  const pestana = useMovil((s) => s.pestana);
  const pantalla = usePantalla();
  const pideSesion = useMundo((s) => !DEMOSTRACION && s.sesion === 'requerida');
  // El service worker de los avisos solo existe en la web compilada (pnpm oficina).
  useEffect(() => { if (import.meta.env.PROD && !DEMOSTRACION) void prepararAvisos(); }, []);
  // "Pedir a la oficina" desde una propuesta: abre Pedirle algo con su texto (si no está abierta ya).
  const propuesta = useUi((s) => s.propuestaAPedir);
  useEffect(() => {
    if (propuesta && useMovil.getState().pila.at(-1) !== 'pedir') useMovil.getState().abrir('pedir');
  }, [propuesta]);
  return (
    <TooltipProvider>
      <div className="movil dark fixed inset-0 flex flex-col bg-[#0f1115] font-sans text-neutral-100">
        <Encabezado />
        <SinServidor />
        <main className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-3 pb-24">
          {CONTENIDO[pestana]()}
        </main>
        <button onClick={() => useMovil.getState().abrir('pedir')} aria-label="Pedirle algo a la oficina"
          className="absolute right-4 bottom-[calc(max(env(safe-area-inset-bottom),8px)+80px)] z-10 grid size-14 place-items-center rounded-full bg-[#3D8BE0] text-white shadow-lg shadow-black/40">
          <Plus className="size-7" />
        </button>
        <BarraInferior />
        {pantalla === 'pedir' && <Pedir />}
        {pantalla === 'conversar' && <ListaConversar />}
        {pantalla === 'proyectos' && <ProyectosMovil />}
        {pantalla === 'camara' && <Camara />}
        {typeof pantalla === 'object' && pantalla && <ChatMovil id={pantalla.chat} />}
        <BriefDialog />
        <DocumentoDialog />
        <DetalleContador />
        <ConversacionDialog />
        {pideSesion && <Login />}
      </div>
    </TooltipProvider>
  );
}
