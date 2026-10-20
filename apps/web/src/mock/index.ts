// Foto inicial de ejemplo: lo que en la Etapa B devolverá GET /api/estado.
import type { Alertas, Costos, EstadoPersonaje } from '@jt/shared';
import type { FotoMundo } from '@/store/mundo';
import alertasJson from '@data/alertas.json';
import costosJson from '@data/costos.json';
import { areasMock } from './areas';
import { personajesMock } from './personajes';
import { actividadMock, corridasMock, decisionesMock, ESPERAS, hallazgosMock, issuesMock, peticionesMock, prsMock, ritmoMock } from './fabrica';
import { calcularMetricas } from './metricas';
import { reposMock } from './brief';
import { conversacionesMock } from './chat';

/** Quién está trabajando al cargar y en qué (el resto arranca libre). */
const TRABAJANDO: Record<string, { corridaId: string; ahora: string }> = {
  jimena: { corridaId: 'c-12', ahora: 'valida la demanda y el contexto del paso RevOps · corrida #12' },
  mariana: { corridaId: 'c-8', ahora: 'propone la campaña y sus textos del paso RevOps · corrida #8' },
  contenido: { corridaId: 'c-8', ahora: 'redacta los textos de la campaña del paso RevOps · corrida #8' },
  juan: { corridaId: 'c-12', ahora: 'lleva el brief del paso Gerencia · corrida #12' },
};

export const fotoMock = (): FotoMundo => {
  const ahora: Record<string, string> = {};
  const estados: Record<string, { estado: EstadoPersonaje; corridaId?: string }> = {};
  for (const [id, t] of Object.entries(TRABAJANDO)) {
    estados[id] = { estado: 'trabajando', corridaId: t.corridaId };
    ahora[id] = t.ahora;
  }
  // Quien espera una decisión de Johan muestra el ícono de espera.
  for (const e of Object.values(ESPERAS)) {
    if (estados[e.persona]) continue;
    estados[e.persona] = { estado: 'esperando', corridaId: e.corridaId };
    ahora[e.persona] = e.ahora;
  }
  const personajes = personajesMock.map((p) => ({ ...p, ...estados[p.id] }));
  const datos = { corridas: corridasMock, prs: prsMock, issues: issuesMock, hallazgos: hallazgosMock, decisiones: decisionesMock };
  return structuredClone({
    metricas: calcularMetricas(datos),
    alertas: alertasJson as Alertas,
    costos: costosJson as Costos,
    ritmo: ritmoMock(),
    ...datos,
    areas: areasMock,
    personajes,
    ahora,
    actividad: actividadMock(),
    conversaciones: conversacionesMock(),
    peticiones: peticionesMock,
    repos: reposMock,
  });
};
