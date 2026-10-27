// Sin conexión con el servidor (también durante el margen antes de borrar sus datos), los botones
// que lo llaman quedan deshabilitados. En la Demostración no hay servidor: todo sigue igual.
import { DEMOSTRACION } from '@/net/modo';
import { useMundo } from '@/store/mundo';

export const SIN_SERVIDOR = 'Sin conexión con el servidor';

export const useSinServidor = () => useMundo((s) => !DEMOSTRACION && s.conexion !== 'en_linea');
