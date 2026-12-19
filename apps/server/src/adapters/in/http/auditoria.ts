// Rutas de Auditoría (fase 13): el botón Revisar ahora y los hallazgos de severidad baja, que no
// tienen tarjeta en la bandeja. Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { InicioRevision } from '../../../application/auditoria';

export interface RutasAuditoria {
  /** Arranca la revisión de Martín sin esperarla, o dice por qué no. */
  iniciar(): InicioRevision;
  corregirHallazgo(id: string): { corrida: { id: string } };
  descartarHallazgo(id: string, motivo?: string): unknown;
}

const esquemaHallazgo = z.object({
  accion: z.enum(['corregir', 'descartar']),
  motivo: z.string().trim().max(500).optional(),
});
const esquemaId = z.string().regex(/^h-[\w-]{1,64}$/);

export function registrarRutasAuditoria(api: FastifyInstance, auditoria: RutasAuditoria) {
  api.post('/api/auditoria/revisar', async () => ({ estado: auditoria.iniciar() }));

  api.post<{ Params: { id: string } }>('/api/hallazgos/:id', async (req, reply) => {
    const id = esquemaId.safeParse(req.params.id);
    const cuerpo = esquemaHallazgo.safeParse(req.body);
    if (!id.success || !cuerpo.success) return reply.code(400).send({ error: 'La acción va como corregir o descartar.' });
    try {
      if (cuerpo.data.accion === 'corregir') return { ok: true, corridaId: auditoria.corregirHallazgo(id.data).corrida.id };
      auditoria.descartarHallazgo(id.data, cuerpo.data.motivo || undefined);
      return { ok: true };
    } catch (e) {
      const status = (e as { status?: number }).status;
      return reply.code(status && status >= 400 ? status : 409).send({ error: e instanceof Error ? e.message : String(e) });
    }
  });
}
