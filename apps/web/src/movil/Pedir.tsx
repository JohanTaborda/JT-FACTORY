// Pedirle algo a la oficina desde el celular: el mismo formulario del PC con controles grandes.
// Al enviar se abre el brief de Juan, como en el PC, y esta pantalla se cierra.
import { FormularioPedido } from '@/ui/RequestBox';
import { useMovil } from './estado';
import { Pantalla } from './Pantalla';

export function Pedir() {
  return (
    <Pantalla titulo="Pedirle algo a la oficina">
      <FormularioPedido movil alEnviar={() => useMovil.getState().volver()} />
    </Pantalla>
  );
}
