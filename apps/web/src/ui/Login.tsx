// Inicio de sesión: solo Johan entra, solo con su contraseña. Aparece cuando el servidor pide
// sesión. Desde aquí también se puede ver la demostración, que no usa el servidor.
import { useState, type FormEvent } from 'react';
import { LockKeyhole, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { iniciarSesion } from '@/net/api';
import { cambiarDemostracion } from '@/net/modo';

export function Login() {
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!contrasena || entrando) return;
    setEntrando(true);
    setError(await iniciarSesion(contrasena));
    setContrasena('');
    setEntrando(false);
  };

  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-neutral-950/55 backdrop-blur-sm">
      <form onSubmit={entrar} className="w-[320px] rounded-2xl bg-neutral-900/95 p-5 text-neutral-100 shadow-2xl ring-1 ring-white/10">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-md bg-[#E0B43C] text-[12px] font-black text-neutral-900">JT</span>
          <span className="text-[18px] font-bold tracking-tight">Factory</span>
        </div>
        <p className="mt-2 text-[12.5px] text-neutral-400">Entra con tu contraseña para ver la oficina en vivo.</p>
        <label className="mt-4 block text-[11px] font-semibold text-neutral-300" htmlFor="contrasena">Contraseña</label>
        <Input id="contrasena" type="password" autoComplete="current-password" autoFocus value={contrasena}
          onChange={(e) => setContrasena(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
          className="mt-1 h-9 border-white/10 bg-white/5 text-[13px] text-neutral-100" />
        {error && <p className="mt-2 text-[11.5px] text-red-300">{error}</p>}
        <Button type="submit" disabled={!contrasena || entrando} className="mt-3 h-9 w-full bg-white text-[12.5px] font-semibold text-neutral-900 hover:bg-white/90">
          <LockKeyhole /> {entrando ? 'Entrando…' : 'Entrar'}
        </Button>
        <button type="button" onClick={() => cambiarDemostracion(true)}
          className="mt-3 inline-flex w-full items-center justify-center gap-1 text-[11px] text-neutral-400 hover:text-white">
          <Play className="size-3" /> Ver la demostración (datos de ejemplo, sin servidor)
        </button>
      </form>
    </div>
  );
}
