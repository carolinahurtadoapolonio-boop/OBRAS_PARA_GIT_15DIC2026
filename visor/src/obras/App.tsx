import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { RECARGA_MS, cargarDatos } from './cargar';
import { conPueblo } from './yolotl';
import { ETAPA, PROGRAMA, SIN_FILTRO, alcaldiaOficial, normalizarFiltro, pasaFiltro, type ColoniaFiltro, type Datos, type Filtro } from './modelo';
import { geometriaColonia } from './colonias';
import { useVista } from './ruta';
import { Mapa, capturador, type Margen } from './Mapa';
import { Reporte, type AlcanceReporte } from './Reporte';
import type { DesdeVisor } from './creador/CreadorReporte';
import { ConfirmarReporte } from './ConfirmarReporte';

// «Crear reporte» y «Crear ficha» (creador nuevo): en el visor público no se ven (pedido del 9 nov 2026); desde el
// 11 nov se abren en la vista de administrador /OBRAS/admin/, con usuario y contraseña (Acceso.tsx, server/admin.mts).
// En local (npm run dev / vite) también se ven en /OBRAS/ para revisarlos.
// El código del creador va aparte y solo se descarga al abrirlo (no pesa en el visor público).
const CREADOR_EN_LOCAL = import.meta.env.DEV;
const CreadorReporte = lazy(() => import('./creador/CreadorReporte').then((m) => ({ default: m.CreadorReporte })));
import { CarruselAlcaldias, Ciudad, Ficha, Galeria, VistaAlcaldia, VistaPrevia } from './Panel';
import { ControlesMapa } from './Analisis';
import { TEMAS, capaEncendida, capasDelTema, temaDisponible } from './temas';

// Lo que se elige (filtros y capas) sobrevive a la navegación y a recargar la pestaña.
function guardado<T>(clave: string, inicial: T): T {
  try {
    const v = JSON.parse(sessionStorage.getItem(clave) ?? 'null');
    return v ?? inicial;
  } catch {
    return inicial;
  }
}
function guardar(clave: string, v: unknown) {
  try {
    sessionStorage.setItem(clave, JSON.stringify(v));
  } catch {
    /* sin almacenamiento: dura lo que la página */
  }
}

export interface Admin { usuario: string; onSalir: () => void }

/** Franja de la vista de administrador: quién entró y «Cerrar sesión». */
const BarraAdmin: React.FC<Admin> = ({ usuario, onSalir }) => (
  <div className="ob-admin-barra" role="region" aria-label="Sesión de administrador">
    <ShieldCheck size={15} aria-hidden="true" />
    <span>Administración · <b>{usuario}</b></span>
    <button type="button" onClick={onSalir}><LogOut size={14} aria-hidden="true" /> Cerrar sesión</button>
  </div>
);

export default function App({ admin }: { admin?: Admin } = {}) {
  const MOSTRAR_CREADOR = CREADOR_EN_LOCAL || !!admin;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState(false);
  const [vista, ir] = useVista();
  const [filtro, setFiltro] = useState<Filtro>(() => normalizarFiltro(guardado('obras-todas:filtro', SIN_FILTRO)));
  const [temas, setTemas] = useState<string[]>(() => guardado('obras:temas', []));
  const [subcapas, setSubcapas] = useState<Record<string, boolean>>(() => guardado('obras:subcapas', {}));
  const [basemap, setBasemap] = useState<'calles' | 'satelite'>('calles');
  const [recentrar, setRecentrar] = useState(0);
  const [resaltada, setResaltada] = useState<string | null>(null);
  const [galeria, setGaleria] = useState<number | null>(null);
  const [colorPor, setColorPor] = useState<'programa' | 'estatus'>(() => guardado('obras-todas:color', 'programa'));
  // Ficha territorial de la alcaldía: se captura el mapa y se abre el reporte imprimible.
  const [reporte, setReporte] = useState<{ alcance: AlcanceReporte; mapa: string | null } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const abrirReporte = useCallback(async (alcance: AlcanceReporte) => {
    setPreparando(true);
    const mapa = capturador.fn ? await capturador.fn(alcance.tipo === 'alcaldia' ? alcance.alcaldia : null).catch(() => null) : null;
    setPreparando(false);
    setReporte({ alcance, mapa });
  }, []);
  const cerrarReporte = useCallback(() => setReporte(null), []);
  // Antes de la ficha rápida se confirma con qué filtros sale (alcaldía, estatus, años y programas).
  const [confirmar, setConfirmar] = useState<AlcanceReporte | null>(null);
  const cancelarConfirmar = useCallback(() => setConfirmar(null), []);
  // «Crear reporte» (9 nov 2026): reporte completo y configurable; arranca con lo que se ve en el visor.
  const [creador, setCreador] = useState<DesdeVisor | null>(null);
  const cerrarCreador = useCallback(() => setCreador(null), []);
  useEffect(() => guardar('obras-todas:color', colorPor), [colorPor]);

  useEffect(() => {
    cargarDatos().then(setDatos, (e) => {
      console.error('[obras] no se pudieron leer los datos', e);
      setFalla(true);
    });
  }, []);
  // Recarga automática (18 nov 2026): con la pestaña a la vista, los datos se vuelven a pedir cada 3 min (lo que tarda el
  // sincronizador) y al regresar a la pestaña después de un minuto. Si las obras no cambiaron, solo se actualiza la hora de
  // «datos al …». Con el creador, un reporte o su confirmación abiertos no se recarga: cambiarían a medio hacer.
  const pausaRecarga = !!creador || !!reporte || !!confirmar;
  useEffect(() => {
    if (pausaRecarga) return;
    let ultima = Date.now();
    const recargar = () => {
      if (document.visibilityState !== 'visible') return;
      ultima = Date.now();
      cargarDatos().then(
        (d) => setDatos((antes) => (!antes || antes.huella !== d.huella ? d : antes.generado === d.generado ? antes : { ...antes, generado: d.generado })),
        () => { /* sin conexión: se queda lo que hay */ }
      );
    };
    const cadaRato = window.setInterval(recargar, RECARGA_MS);
    const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultima > 60_000) recargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { window.clearInterval(cadaRato); document.removeEventListener('visibilitychange', alVolver); };
  }, [pausaRecarga]);
  useEffect(() => guardar('obras-todas:filtro', filtro), [filtro]);
  useEffect(() => {
    guardar('obras:temas', temas);
    guardar('obras:subcapas', subcapas);
  }, [temas, subcapas]);

  const obras = datos?.obras ?? [];
  const visibles = useMemo(() => obras.filter((o) => pasaFiltro(o, filtro)), [obras, filtro]);
  const idsVisibles = useMemo(() => new Set(visibles.map((o) => o.id)), [visibles]);
  // Un enlace viejo a un polígono Yólotl (hoy dividido en UT) abre la primera de sus UT.
  const seleccion = vista.nivel === 'obra' ? obras.find((o) => o.id === vista.id) ?? obras.find((o) => o.pueblo?.id === vista.id) ?? null : null;
  const desde = vista.nivel === 'obra' && vista.alcaldia ? alcaldiaOficial(vista.alcaldia) : null;
  const alcaldia = seleccion ? (desde && seleccion.alcaldias.includes(desde) ? desde : seleccion.alcaldias[0] ?? null) : vista.nivel === 'alcaldia' ? alcaldiaOficial(vista.alcaldia) : null;
  const nivel = seleccion ? 'obra' : alcaldia ? 'alcaldia' : 'ciudad';
  // Ciudad en calles; alcaldía y obra en satélite (el botón manda mientras no cambie la escala).
  const enCiudad = nivel === 'ciudad';
  useEffect(() => setBasemap(enCiudad ? 'calles' : 'satelite'), [enCiudad]);
  useEffect(() => {
    setResaltada(null);
    setGaleria(null);
  }, [seleccion?.id, alcaldia]);

  const aCiudad = useCallback(() => ir({ nivel: 'ciudad' }), [ir]);
  const aAlcaldia = useCallback((a: string) => ir({ nivel: 'alcaldia', alcaldia: a }), [ir]);
  const aObra = useCallback((id: string) => ir({ nivel: 'obra', id, alcaldia: alcaldia ?? undefined }), [ir, alcaldia]);
  // Colonia (9 dic 2026): desde el buscador entra a su alcaldía con la colonia elegida; fuera de esa alcaldía se suelta.
  const aColonia = useCallback((c: ColoniaFiltro) => { setFiltro((f) => ({ ...f, colonia: c })); ir({ nivel: 'alcaldia', alcaldia: c.alcaldia }); }, [ir]);
  // Solo cuando cambia la alcaldía (la ruta cambia un instante después del filtro).
  const alcaldiaAntes = useRef(alcaldia);
  useEffect(() => {
    if (alcaldiaAntes.current === alcaldia) return;
    alcaldiaAntes.current = alcaldia;
    setFiltro((f) => (f.colonia && f.colonia.alcaldia !== alcaldia ? { ...f, colonia: null } : f));
  }, [alcaldia]);
  const [zonaUt, setZona] = useState<GeoJSON.Geometry | null>(null);
  // Colonia registrada (sin polígono): el encuadre va a los puntos de sus obras.
  const zonaColonia = useMemo<GeoJSON.Geometry | null>(() => {
    if (filtro.colonia?.tipo !== 'colonia') return null;
    const pts = obras.filter((o) => o.coordenadas && pasaFiltro(o, filtro)).map((o) => o.coordenadas!);
    return pts.length ? { type: 'MultiPoint', coordinates: pts } : null;
  }, [obras, filtro.colonia?.clave, filtro.colonia?.tipo]); // eslint-disable-line react-hooks/exhaustive-deps
  const zona = zonaUt ?? zonaColonia;
  useEffect(() => {
    let vivo = true;
    setZona(null);
    if (filtro.colonia) geometriaColonia(filtro.colonia).then((g) => vivo && setZona(g)).catch(() => {});
    return () => { vivo = false; };
  }, [filtro.colonia?.clave, filtro.colonia?.alcaldia]); // eslint-disable-line react-hooks/exhaustive-deps

  // Teclado: ← → entre las obras de la lista a la vista; Esc sube un nivel.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (galeria !== null || (e.target as HTMLElement).closest?.('input, select, textarea')) return;
      if (seleccion && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const lista = visibles.filter((o) => !alcaldia || o.alcaldias.includes(alcaldia));
        const k = lista.findIndex((o) => o.id === seleccion.id);
        const sig = lista[k + (e.key === 'ArrowRight' ? 1 : -1)];
        if (sig) aObra(sig.id);
      } else if (e.key === 'Escape') {
        if (seleccion && alcaldia) aAlcaldia(alcaldia);
        else if (alcaldia || seleccion) aCiudad();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [galeria, seleccion, alcaldia, visibles, aObra, aAlcaldia, aCiudad]);

  // El encuadre deja libre lo que tapan el panel, el carrusel y la vista previa (igual que UTOPÍAS).
  const panel = useRef<HTMLElement>(null);
  const controles = useRef<HTMLDivElement>(null);
  const previa = useRef<HTMLElement>(null);
  const [margen, setMargen] = useState<Margen>({ top: 0, right: 0, bottom: 0, left: 0 });
  useLayoutEffect(() => {
    const medir = () => {
      const p = panel.current?.getBoundingClientRect();
      if (!p) return;
      const W = window.innerWidth, H = window.innerHeight;
      const panelAbajo = p.top > H * 0.3;
      const m: Margen = { top: 0, right: 0, bottom: 0, left: 0 };
      if (panelAbajo) m.bottom = Math.round(H - p.top);
      else m.left = Math.round(p.right);
      const c = controles.current?.querySelector('.ut-base')?.getBoundingClientRect();
      const ancla = controles.current?.getBoundingClientRect();
      const enFila = !!ancla && ancla.width > ancla.height * 2.2;
      if (c && enFila && panelAbajo) m.top = Math.round(Math.max(c.bottom, controles.current!.querySelector('.ut-analisis-btn')?.getBoundingClientRect().bottom ?? 0));
      const v = previa.current?.getBoundingClientRect();
      if (v && v.width > 0 && !panelAbajo) m.right = Math.round(W - v.left);
      const carrusel = document.querySelector('.ut-carrusel-alcaldias')?.getBoundingClientRect();
      if (nivel === 'ciudad' && !panelAbajo && carrusel && carrusel.width > 0) m.left = Math.max(m.left, Math.round(carrusel.right));
      document.documentElement.style.setProperty('--ut-panel-borde', `${Math.round(p.right)}px`);
      document.documentElement.style.setProperty('--ut-carrusel-top', `${Math.round(p.bottom + Math.max(16, H * 0.02))}px`);
      setMargen((prev) => (prev.top === m.top && prev.right === m.right && prev.bottom === m.bottom && prev.left === m.left ? prev : m));
    };
    medir();
    const ro = new ResizeObserver(medir);
    if (panel.current) ro.observe(panel.current);
    if (controles.current) ro.observe(controles.current);
    if (previa.current) ro.observe(previa.current);
    window.addEventListener('resize', medir);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [datos, nivel, seleccion?.id, filtro]);

  const capas = useMemo(() => {
    if (!datos) return [];
    return TEMAS.filter((t) => temas.includes(t.id) && temaDisponible(t, datos.capas)).flatMap((t) =>
      capasDelTema(t, datos.capas).filter((c) => c.estado === 'disponible' && capaEncendida(c, subcapas))
    );
  }, [datos, temas, subcapas]);

  if (falla) {
    return (
      <main className="ut-aviso">
        <p>No se pudo cargar la información de las obras.</p>
        <button type="button" className="ut-btn ut-btn-solido" onClick={() => location.reload()}>Volver a intentar</button>
      </main>
    );
  }

  const conFotos = !!seleccion?.fotos.length;
  return (
    <div className="ut-app ob-app" data-momento="explorador" data-nivel={nivel === 'obra' ? 'utopia' : nivel} data-base={basemap} data-consulta={galeria !== null ? 'galeria' : undefined} data-sin-previa={(seleccion && !conFotos) || undefined}>
      <div className="ut-escena">
        <Mapa
          obras={obras}
          visibles={idsVisibles}
          geometrias={datos?.geometrias ?? new Map()}
          alcaldia={alcaldia}
          seleccion={seleccion}
          resaltada={resaltada}
          capas={capas}
          basemap={basemap}
          margen={margen}
          recentrar={recentrar}
          colorPor={colorPor}
          zona={zona}
          onObra={aObra}
          onAlcaldia={aAlcaldia}
          onResaltar={setResaltada}
        />

        <aside className="ut-panel" ref={panel} data-nivel={nivel === 'obra' ? 'utopia' : nivel} aria-label="Obras">
          {!datos ? (
            <p className="ut-cargando">Cargando…</p>
          ) : seleccion ? (
            <Ficha key={seleccion.id} obra={seleccion} desde={alcaldia} onAlcaldia={aAlcaldia} onCiudad={aCiudad} onUbicar={() => setRecentrar((n) => n + 1)} onFotos={setGaleria} onCrearFicha={MOSTRAR_CREADOR ? () => setCreador({ tipo: 'obra', obra: seleccion.id }) : undefined} />
          ) : alcaldia ? (
            <VistaAlcaldia key={alcaldia} alcaldia={alcaldia} obras={visibles} resaltada={resaltada} onObra={aObra} onCiudad={aCiudad} onResaltar={setResaltada} onReporte={() => setConfirmar({ tipo: 'alcaldia', alcaldia, zona: filtro.colonia?.alcaldia === alcaldia ? filtro.colonia : undefined })} preparandoReporte={preparando} onCrearReporte={MOSTRAR_CREADOR ? () => setCreador({ tipo: 'alcaldia', alcaldia, etapas: filtro.etapas, anios: filtro.anios, dgs: filtro.dgs, programas: filtro.programas }) : undefined} etapasFiltro={filtro.etapas} todas={obras} filtro={filtro} onFiltro={setFiltro} />
          ) : (
            <Ciudad obras={obras} visibles={visibles} filtro={filtro} onFiltro={setFiltro} onAlcaldia={aAlcaldia} onObra={aObra} onColonia={aColonia} generado={datos.generado} colorPor={colorPor} onColorPor={setColorPor} onReporte={() => setConfirmar({ tipo: 'programa', programas: filtro.programas })} preparandoReporte={preparando} onCrearReporte={MOSTRAR_CREADOR ? () => setCreador({ tipo: filtro.programas.length ? 'programa' : 'alcaldia', etapas: filtro.etapas, anios: filtro.anios, dgs: filtro.dgs, programas: filtro.programas }) : undefined} />
          )}
        </aside>

        {seleccion && conFotos && (
          <aside className="ut-previa" ref={previa} aria-label={`Fotografías de ${seleccion.titulo}`}>
            <VistaPrevia key={seleccion.id} obra={seleccion} onAbrir={setGaleria} />
          </aside>
        )}

        {datos && nivel === 'ciudad' && <CarruselAlcaldias obras={visibles} onAlcaldia={aAlcaldia} />}

        <div className="ut-controles-ancla" ref={controles}>
          {datos && (
            <ControlesMapa capas={datos.capas} activos={temas} onCambiar={setTemas} subcapas={subcapas} onSubcapas={setSubcapas} basemap={basemap} onBasemap={setBasemap} />
          )}
        </div>

        {seleccion && galeria !== null && <Galeria obra={seleccion} inicio={galeria} onCerrar={() => setGaleria(null)} />}
      </div>
      {reporte && datos && (
        <Reporte
          alcance={reporte.alcance}
          obras={conPueblo(visibles)}
          todas={obras}
          mapa={reporte.mapa}
          geometrias={datos.geometrias}
          colorPor={colorPor}
          etapasFiltro={filtro.etapas}
          aniosFiltro={filtro.anios}
          dgsFiltro={filtro.dgs}
          programasFiltro={filtro.programas}
          filtros={[
            filtro.etapas.length ? filtro.etapas.map((e) => ETAPA.get(e)?.nombre).join(' y ') : null,
            filtro.anios.length ? `años ${filtro.anios.join(', ')}` : null,
            filtro.dgs?.length ? filtro.dgs.join(', ') : null,
            filtro.programas.length ? filtro.programas.map((id) => PROGRAMA.get(id)?.corto ?? id).join(', ') : null
          ].filter(Boolean).join(' · ') || null}
          onCerrar={cerrarReporte}
        />
      )}
      {confirmar && datos && (
        <ConfirmarReporte alcance={confirmar} obras={visibles} filtro={filtro} preparando={preparando} onCancelar={cancelarConfirmar}
          onGenerar={() => { const a = confirmar; abrirReporte(a).then(() => setConfirmar(null)); }} />
      )}
      {creador && datos && (
        <Suspense fallback={<div className="ob-confirmar-fondo" role="status"><p className="ob-abriendo">Abriendo el creador de reportes…</p></div>}>
          <CreadorReporte obras={obras} geometrias={datos.geometrias} desde={creador} onCerrar={cerrarCreador} />
        </Suspense>
      )}
      {admin && <BarraAdmin {...admin} />}
    </div>
  );
}
