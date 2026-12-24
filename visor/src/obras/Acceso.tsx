// /OBRAS/admin/ (11 nov 2026): inicio de sesión y, con sesión, el visor completo con el creador de reportes.
// El visor público (/OBRAS/) sigue igual y sin creador.

import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import logoGobierno from '../assets/logo-gobierno-cdmx.png';
import App from './App';
import { entrar, mensajeAcceso, salir, sesionVigente, urlPublica, usuariosAdmin, type SesionAdmin, type UsuarioAdmin } from './sesionAdmin';

export const VistaAdmin: React.FC = () => {
  const [sesion, setSesion] = useState<SesionAdmin | null | 'revisando'>('revisando');
  useEffect(() => {
    document.title = 'Administración · Obras · SOBSE';
    sesionVigente().then(setSesion);
  }, []);

  if (sesion === 'revisando') return <main className="ob-acceso" aria-busy="true"><p className="ob-acceso-revisando">Revisando la sesión…</p></main>;
  if (!sesion) return <Entrar onEntrar={setSesion} />;
  return <App admin={{ usuario: sesion.nombre || sesion.usuario, onSalir: () => { salir(); setSesion(null); } }} />;
};

const Entrar: React.FC<{ onEntrar: (s: SesionAdmin) => void }> = ({ onEntrar }) => {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [ver, setVer] = useState(false);
  const [mayus, setMayus] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const campoUsuario = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const campoClave = useRef<HTMLInputElement>(null);
  // Usuarios para elegir (26 nov 2026): se elige de la lista en vez de escribirlo. Sin lista, se escribe como antes.
  const [lista, setLista] = useState<UsuarioAdmin[] | null>(null);
  useEffect(() => {
    let vivo = true;
    usuariosAdmin().then((l) => {
      if (!vivo) return;
      setLista(l);
      if (l.length === 1) setUsuario(l[0].usuario);
    });
    return () => { vivo = false; };
  }, []);
  useEffect(() => { if (lista) (lista.length === 1 ? campoClave : campoUsuario).current?.focus(); }, [lista]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!usuario.trim()) { setError(lista?.length ? 'Elige tu usuario.' : 'Escribe tu usuario.'); campoUsuario.current?.focus(); return; }
    if (!clave) { setError('Escribe tu contraseña.'); campoClave.current?.focus(); return; }
    setEnviando(true);
    setError(null);
    try {
      onEntrar(await entrar(usuario.trim(), clave));
    } catch (x) {
      setError(mensajeAcceso(x));
      setClave('');
      campoClave.current?.focus();
    } finally {
      setEnviando(false);
    }
  };
  const revisarMayus = (e: React.KeyboardEvent<HTMLInputElement>) => setMayus(e.getModifierState?.('CapsLock') ?? false);

  return (
    <main className="ob-acceso">
      <form className="ob-acceso-tarjeta" onSubmit={enviar} noValidate aria-labelledby="ob-acceso-titulo">
        <header>
          <img src={logoGobierno} alt="Gobierno de la Ciudad de México" />
          <p className="ut-antetitulo">Secretaría de Obras y Servicios</p>
          <h1 id="ob-acceso-titulo">Obras <span>2024–2026</span></h1>
          <p className="ob-acceso-sub"><ShieldCheck size={16} aria-hidden="true" /> Administración · Creador de reportes</p>
        </header>

        <label className="ob-acceso-campo">
          <span>Usuario</span>
          {lista === null ? (
            <select disabled aria-busy="true"><option>Cargando usuarios…</option></select>
          ) : lista.length ? (
            <select ref={campoUsuario} name="username" autoComplete="username" value={usuario} onChange={(e) => { setUsuario(e.target.value); setError(null); campoClave.current?.focus(); }}
              disabled={enviando} aria-invalid={(!!error && !usuario) || undefined}>
              <option value="" disabled>Elige tu usuario</option>
              {lista.map((x) => <option key={x.usuario} value={x.usuario}>{x.nombre}</option>)}
            </select>
          ) : (
            <input ref={campoUsuario} name="username" autoComplete="username" autoCapitalize="characters" spellCheck={false}
              value={usuario} onChange={(e) => setUsuario(e.target.value)} disabled={enviando} aria-invalid={!!error || undefined} />
          )}
        </label>
        <label className="ob-acceso-campo">
          <span>Contraseña</span>
          <span className="ob-acceso-clave">
            <input ref={campoClave} name="password" type={ver ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="off" spellCheck={false}
              value={clave} onChange={(e) => setClave(e.target.value)} onKeyDown={revisarMayus} onKeyUp={revisarMayus} disabled={enviando}
              aria-invalid={!!error || undefined} aria-describedby={mayus ? 'ob-acceso-mayus' : undefined} />
            <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
              {ver ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </span>
        </label>
        {mayus && <p id="ob-acceso-mayus" className="ob-acceso-aviso">Bloq Mayús está activado.</p>}
        <p className="ob-acceso-error" role="alert">{error}</p>

        <button type="submit" className="ut-btn ut-btn-solido ob-acceso-entrar" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <a className="ob-acceso-publico" href={urlPublica()}>Ir al visor público</a>
      </form>
    </main>
  );
};

