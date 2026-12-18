import { lazy, Suspense } from 'react';
import { capaEtiquetas } from './scene/capas';
import { AppMovil } from './movil/AppMovil';
import { useEsCelular } from './movil/vista';

// La escena 3D y la interfaz del PC van en sus propios archivos: el celular no los descarga (la
// escena solo en la cámara de vigilancia).
const Office = lazy(() => import('./scene/Office').then((m) => ({ default: m.Office })));
const Interfaz = lazy(() => import('./ui/Interfaz').then((m) => ({ default: m.Interfaz })));

export default function App() {
  const celular = useEsCelular();
  if (celular) return <AppMovil />;
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#a9cf7d]">
      <Suspense fallback={null}>
        <Office />
      </Suspense>
      <div ref={(el) => { if (el) capaEtiquetas.current = el; }} className="pointer-events-none absolute inset-0 overflow-hidden" />
      <Suspense fallback={null}>
        <Interfaz />
      </Suspense>
    </div>
  );
}
