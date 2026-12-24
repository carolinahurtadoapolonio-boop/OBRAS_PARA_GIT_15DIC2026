import { useCallback, useEffect, useState } from 'react';

// Dónde está el explorador, en la dirección de la página: recargar o compartir
// el enlace deja la misma vista.
//   #/                       la ciudad
//   #/alcaldia/Iztacalco     una alcaldía y sus obras
//   #/obra/<clave_unica>     ficha de una obra
export type Vista = { nivel: 'ciudad' } | { nivel: 'alcaldia'; alcaldia: string } | { nivel: 'obra'; id: string; alcaldia?: string };

function leer(): Vista {
  const [, tipo, valor, extra] = location.hash.replace(/^#/, '').split('/').map((x) => decodeURIComponent(x));
  if (tipo === 'alcaldia' && valor) return { nivel: 'alcaldia', alcaldia: valor };
  if (tipo === 'obra' && valor) return { nivel: 'obra', id: valor, alcaldia: extra || undefined };
  return { nivel: 'ciudad' };
}

function escribir(v: Vista): string {
  if (v.nivel === 'alcaldia') return `#/alcaldia/${encodeURIComponent(v.alcaldia)}`;
  if (v.nivel === 'obra') return `#/obra/${encodeURIComponent(v.id)}${v.alcaldia ? `/${encodeURIComponent(v.alcaldia)}` : ''}`;
  return '#/';
}

export function useVista(): [Vista, (v: Vista) => void] {
  const [vista, setVista] = useState<Vista>(leer);
  useEffect(() => {
    const alCambiar = () => setVista(leer());
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  const ir = useCallback((v: Vista) => {
    const h = escribir(v);
    if (location.hash !== h) location.hash = h;
    else setVista(v);
  }, []);
  return [vista, ir];
}
