import { Office } from './scene/Office';
import { capaEtiquetas } from './scene/capas';
import { Interfaz } from './ui/Interfaz';

export default function App() {
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#a9cf7d]">
      <Office />
      <div ref={(el) => { if (el) capaEtiquetas.current = el; }} className="pointer-events-none absolute inset-0 overflow-hidden" />
      <Interfaz />
    </div>
  );
}
