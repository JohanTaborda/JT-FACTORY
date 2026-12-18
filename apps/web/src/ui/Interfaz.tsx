// Distribución de la interfaz: barra superior, decisiones a la izquierda y, a la derecha,
// el pedido, el personaje seleccionado y la actividad. En modo Contemplar se ocultan los
// paneles. Esc reduce el chat expandido, cierra el chat o la selección y vuelve a la vista general.
import { Smartphone } from 'lucide-react';
import { preferirVistaPc, usePrefierePc } from '@/movil/vista';
import { useEffect } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { avisoSinConexion, ordenarDecisiones, useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { Hud } from './Hud';
import { DecisionCards } from './DecisionCards';
import { RequestBox } from './RequestBox';
import { SelectedPanel } from './SelectedPanel';
import { ActivityFeed } from './ActivityFeed';
import { MeetingMenu } from './MeetingMenu';
import { MeetingPanel } from './MeetingPanel';
import { TableroDialog } from './TableroDialog';
import { BriefDialog } from './BriefDialog';
import { DocumentoDialog } from './DocumentoDialog';
import { DetalleContador } from './DetalleContador';
import { JuntaDialog } from './HistorialJuntas';
import { ConversacionDialog } from './ConversacionDialog';
import { Giro, Legend } from './Legend';
import { Icono } from './Icono';
import { Login } from './Login';
import { DEMOSTRACION } from '@/net/modo';
import { ICONO_ESPERA } from './iconos';

function useTeclaEsc() {
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const ui = useUi.getState();
      if (ui.juntaAbierta) ui.abrirJunta(null);
      else if (ui.conversacionAbierta) ui.abrirConversacion(null);
      else if (ui.chatExpandido) ui.setChatExpandido(false);
      else if (ui.contemplar) ui.setContemplar(false);
      else if (ui.chatAbierto) ui.setChat(false);
      else ui.cerrar();
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, []);
}

function Contemplando() {
  const pendientes = useMundo((s) => ordenarDecisiones(s.decisiones, s.hallazgos).length);
  return (
    <>
      <div className="pointer-events-auto absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full bg-neutral-900/75 px-4 py-1.5 text-[12px] text-neutral-200 ring-1 ring-white/10 backdrop-blur-md">
        <span className="font-semibold">JT Factory · Contemplando</span>
        <button className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] hover:bg-white/20" onClick={() => useUi.getState().setContemplar(false)}>Salir (Esc)</button>
      </div>
      {pendientes > 0 && (
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-full bg-neutral-900/80 px-3 py-1 text-[11.5px] font-semibold text-red-300 ring-1 ring-white/10 backdrop-blur-md">
          <Icono path={ICONO_ESPERA} className="size-3.5" /> {pendientes} decisiones esperan a Johan
        </div>
      )}
    </>
  );
}

/** Durante una junta, el panel del personaje se convierte en "Junta en curso" (salvo que elijas a alguien). */
function PanelCentral() {
  const hayJunta = useMundo((s) => !!s.junta && s.junta.estado !== 'terminada');
  const personajeId = useUi((s) => s.personajeId);
  return hayJunta && !personajeId ? <MeetingPanel /> : <SelectedPanel />;
}

/**
 * Sin servidor (al abrir la página o cuando sus datos se borraron por falta de conexión): un aviso
 * en lugar de una oficina vacía sin explicación. La pista para arrancarlo es solo de desarrollo.
 */
function SinServidor() {
  const visible = useMundo((s) => !DEMOSTRACION && avisoSinConexion(s));
  if (!visible) return null;
  return (
    <div className="pointer-events-auto absolute top-1/2 left-1/2 z-40 w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-neutral-900/90 p-4 text-center text-[12.5px] text-neutral-300 ring-1 ring-white/10 backdrop-blur-md">
      <p className="font-semibold text-neutral-100">No hay conexión con el servidor</p>
      <p className="mt-1">
        Reintentando cada pocos segundos.
        {import.meta.env.DEV && <> Arráncalo con <code className="rounded bg-white/10 px-1">pnpm --filter server dev</code>.</>}
      </p>
    </div>
  );
}

/**
 * En un celular que eligió "Ver versión de PC": un botón siempre visible para volver a la interfaz
 * del celular (también en la Demostración, donde no está la insignia del servidor).
 */
function VolverAlCelular() {
  const prefierePc = usePrefierePc();
  if (!prefierePc) return null;
  return (
    <button onClick={() => preferirVistaPc(false)}
      className="pointer-events-auto fixed bottom-[max(env(safe-area-inset-bottom),12px)] left-1/2 z-[70] flex h-12 -translate-x-1/2 items-center gap-2 rounded-full bg-[#3D8BE0] px-5 text-[15px] whitespace-nowrap font-semibold text-white shadow-xl shadow-black/40">
      <Smartphone className="size-5" /> Volver a la versión del celular
    </button>
  );
}

export function Interfaz() {
  useTeclaEsc();
  const contemplar = useUi((s) => s.contemplar);
  const pideSesion = useMundo((s) => !DEMOSTRACION && s.sesion === 'requerida');
  return (
    <TooltipProvider>
      <div className="dark pointer-events-none absolute inset-0 z-30 font-sans text-neutral-100">
        {contemplar ? <Contemplando /> : (
          <>
            <Hud />
            <DecisionCards />
            <div className="pointer-events-none absolute top-[88px] right-3 bottom-3 z-10 flex w-[336px] flex-col gap-2.5">
              <RequestBox />
              <PanelCentral />
              <ActivityFeed />
            </div>
            <Legend />
            <Giro />
          </>
        )}
        <MeetingMenu />
        <TableroDialog />
        <BriefDialog />
        <DocumentoDialog />
        <DetalleContador />
        <JuntaDialog />
        <ConversacionDialog />
        <SinServidor />
        {pideSesion && <Login />}
        <VolverAlCelular />
      </div>
    </TooltipProvider>
  );
}
