import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Braces, ChevronDown, FileSpreadsheet, FolderOpen, MapPinned, Move, MousePointerClick, Pencil, Printer, RotateCcw, Save, X } from 'lucide-react';
import { conEnProyecto, fuenteSipro, ponerSiproVivo, textoFuenteSipro } from './enProyecto';
import { conPueblo } from '../yolotl';
import { comentariosDeBase, siproDeBase } from '../sesionAdmin';
import { EditorComentarios } from './EditorComentarios';
import { EJES, ETAPAS_REPORTE, OTRAS, PROGRAMA, PROGRAMAS, esOtraAccion, formatoEntero, lugarDe, porDg, type Etapa, type Obra } from '../modelo';
import { NOTA_APROXIMADO, complemento, parteMonto } from '../Reporte';
import { parteEnAlcaldias } from '../tramos';
import { ALCALDIA_POR_NOMBRE } from '../Mapa';
import type { Acomodar } from './Movible';
import { FichaCompleta, hojasActivas, numerosListado, type MapaHoja } from './FichaCompleta';
import { AjustarEncuadre } from './AjustarEncuadre';
import { FichaObra } from './FichaObra';
import { EditorHojasExtra } from './HojasExtra';
import { dibujarMapa, claveMapa, type PedidoMapa } from './mapaReporte';
import { MapaElegir } from './MapaElegir';
import { cargarUts, type UtRasgo } from './utCapa';
import { cargarCuadrantes, conSectores, type Cuadrante } from './sectores';
import { descargarXlsx } from './escribirXlsx';
import { hojasExcel, nombreArchivo } from './excel';
import { datosReporte, geojsonReporte, jsonReporte } from './exportar';
import {
  SIN_SECTOR, BASES_MAPA, ELEMENTOS_MAPA, MEDIDA_MAPA, PAPELES_MAPA, COLUMNAS, COLUMNAS_PROYECTO, EJES_FILTRO, FORMATOS, GRAFICAS, HOJAS, NIVELES, nivelesEfectivos, leerReporteGuardado, reporteAArchivo, MARGEN, ORIENTACIONES, PALETAS, PAPELES, RADIOS, BUFER_MAX, BUFER_PASO, TIPOS, medidasHoja, agruparEfectivo, autos, cercanas, coincide, columnasEfectivas, contarPor, contexto, ejeDe,
  faltaElegir, ordenListado, fechaArchivo, fechaHoy, filtroInicial, formatoInicial, formatosDe, frase, guardarEstilo, hayEdicion, hojasDe, leerEstilo, moverHoja, obrasDeFicha,
  leerMonto, montoDe, montoInvalido, montosDelReporte, montoTotalReporte, ordenarProgramas, sumaMontos, tieneDetalle, type EdicionObra,
  ordenarAlcaldias, ordenarHojas, pasa, porDefinirReporte, soltarColonias, territoriosDisponibles, textoRadio,
  type Agrupar, type Caja, type Columna, type Nivel, type Desde, type FormatoId, type FiltroReporte, type HojaId, type OpcionesReporte, type OrdenAlcaldias, type OrdenObras,
  type BaseMapa, type Grafica, type HojaMapa, type Limites, type Orientacion, type OrdenProgramas, type Papel, type PapelMapa, type TipoFicha,
  comentariosPorObra, comentariosPorPrograma, conComentariosBase, type ComentarioPrograma
} from './opciones';
import '../reporte.css';
import './creador.css';

// «Crear reporte» (9 nov 2026): fichas configurables de seis tipos —toda la Ciudad (13 nov 2026), alcaldía, programa,
// Unidad Territorial, colonia y obra—. Cada tipo trae sus filtros, sus hojas, sus formatos y sus textos automáticos. Cuatro pasos y,
// a la derecha, la vista previa, que es el reporte mismo: se guarda como PDF con «Imprimir» y se descarga en
// Excel. La ficha rápida (botón «Reporte») sigue igual. Solo se recuerdan el estilo y el listado (en este
// equipo); filtros, hojas y textos empiezan de nuevo en cada reporte.

export interface DesdeVisor extends Desde { tipo?: TipoFicha }

const MAX_LISTA = 80;

const alterna = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

const Chip: React.FC<{ activo: boolean; onClick: () => void; n?: number; color?: string; children: React.ReactNode; titulo?: string }> = ({ activo, onClick, n, color, children, titulo }) => (
  <button type="button" className="cr-chip" aria-pressed={activo} onClick={onClick} title={titulo} data-cero={n === 0 || undefined}>
    {color && <i style={{ background: color }} aria-hidden="true" />}
    <span>{children}</span>
    {n != null && <b>{formatoEntero(n)}</b>}
  </button>
);
const Seccion: React.FC<{ titulo: string; nota?: React.ReactNode; acciones?: React.ReactNode; children: React.ReactNode; principal?: boolean }> = ({ titulo, nota, acciones, children, principal }) => (
  <section className="cr-seccion" data-principal={principal || undefined}>
    <header><h3>{titulo}</h3>{acciones}</header>
    {nota && <p className="cr-nota">{nota}</p>}
    {children}
  </section>
);
/** Opciones avanzadas plegadas: el resumen dice lo que está elegido ahora. */
const Plegable: React.FC<{ titulo: string; resumen?: React.ReactNode; children: React.ReactNode; abierto?: boolean }> = ({ titulo, resumen, children, abierto }) => (
  <details className="cr-plegable" open={abierto || undefined}>
    <summary><span><b>{titulo}</b>{resumen && <small>{resumen}</small>}</span><ChevronDown size={16} aria-hidden="true" /></summary>
    <div className="cr-plegable-cuerpo">{children}</div>
  </details>
);
/** Opciones como botones compactos en fila (10 nov 2026: más fácil que la lista de círculos); la explicación sale
 *  solo de la opción elegida, debajo. */
function Opciones<T extends string | number>({ valor, opciones, onCambio, nombre, visible }: { valor: T; opciones: { id: T; nombre: string; nota?: string; deshabilitada?: boolean }[]; onCambio: (v: T) => void; nombre: string; visible?: boolean }) {
  const elegida = opciones.find((x) => x.id === valor);
  return (
    <div className="cr-opciones" role="radiogroup" aria-label={nombre}>
      {visible && <p className="cr-subtitulo">{nombre}</p>}
      <div className="cr-opciones-fila">
        {opciones.map((x) => (
          <label key={String(x.id)} data-deshabilitada={x.deshabilitada || undefined} title={x.nota}>
            <input type="radio" name={nombre} checked={valor === x.id} disabled={x.deshabilitada} onChange={() => onCambio(x.id)} />
            <span>{x.nombre}</span>
          </label>
        ))}
      </div>
      {elegida?.nota && <p className="cr-opcion-nota">{elegida.nota}</p>}
    </div>
  );
}
const Casilla: React.FC<{ marcada: boolean; onCambio: (v: boolean) => void; children: React.ReactNode; deshabilitada?: boolean; nota?: string }> = ({ marcada, onCambio, children, deshabilitada, nota }) => (
  <label className="cr-casilla" data-deshabilitada={deshabilitada || undefined}>
    <input type="checkbox" checked={marcada} disabled={deshabilitada} onChange={(e) => onCambio(e.target.checked)} />
    <span>{children}{nota && <small>{nota}</small>}</span>
  </label>
);

/** Lista de revisión (10 dic 2026): fuera del reporte; palomita donde a la obra le faltan frentes (alcances) o información general. */
const ListaRevision: React.FC<{ obras: Obra[] }> = ({ obras }) => {
  const filas = useMemo(() => [...obras].sort((a, b) => (PROGRAMA.get(a.programa)?.nombre ?? a.programa).localeCompare(PROGRAMA.get(b.programa)?.nombre ?? b.programa, 'es') || a.titulo.localeCompare(b.titulo, 'es')), [obras]);
  const sinFrentes = obras.filter((x) => !x.alcances.length).length;
  const sinInfo = obras.filter((x) => !x.info.length).length;
  return (
    <details className="cr-revision" open>
      <summary>
        <b>Lista de revisión</b>
        <span>{formatoEntero(obras.length)} obras · {formatoEntero(sinFrentes)} sin frentes · {formatoEntero(sinInfo)} sin info · no va en el reporte</span>
      </summary>
      <div className="cr-revision-tabla">
        <table>
          <thead><tr><th scope="col">Obra</th><th scope="col">No tiene frentes</th><th scope="col">No tiene info</th></tr></thead>
          <tbody>
            {filas.map((x) => (
              <tr key={x.id}>
                <td>{x.titulo}<small>{PROGRAMA.get(x.programa)?.corto ?? x.programa} · {x.alcaldias[0] ?? 'Sin alcaldía'}{x.anio ? ` · ${x.anio}` : ''}</small></td>
                <td><input type="checkbox" checked={!x.alcances.length} readOnly tabIndex={-1} aria-label={`${x.titulo}: ${x.alcances.length ? 'tiene' : 'no tiene'} frentes`} /></td>
                <td><input type="checkbox" checked={!x.info.length} readOnly tabIndex={-1} aria-label={`${x.titulo}: ${x.info.length ? 'tiene' : 'no tiene'} info`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
};

const tipoInicial = (d: DesdeVisor): TipoFicha => d.tipo ?? (d.obra ? 'obra' : d.alcaldia ? 'alcaldia' : d.programas?.length ? 'programa' : 'alcaldia');

export const CreadorReporte: React.FC<{ obras: Obra[]; geometrias: Map<string, GeoJSON.Geometry>; desde: DesdeVisor; onCerrar: () => void }> = ({ obras: obrasVisor, geometrias, desde: desdeVisor, onCerrar }) => {
  // «En proyecto» (SIPRO, 30 nov 2026): solo aquí, en el creador de reportes.
  const [o, setO] = useState<OpcionesReporte>(() => FORMATOS.find((f) => f.id === formatoInicial(tipoInicial(desdeVisor)))!.aplicar(leerEstilo()));
  // Proyectos de SIPRO en vivo (7 dic 2026): al abrir se piden a la API; mientras, o si falla, el corte fijo.
  const [siproVer, setSiproVer] = useState(0);
  useEffect(() => { let vivo = true; siproDeBase().then((d) => { if (vivo && d) { ponerSiproVivo(d); setSiproVer((v) => v + 1); } }); return () => { vivo = false; }; }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const obrasBase = useMemo(() => conPueblo(conEnProyecto(obrasVisor)), [obrasVisor, siproVer]);
  const [desde] = useState(() => ({ ...desdeVisor, etapas: desdeVisor.etapas ?? [] }));
  const [tipo, setTipo] = useState<TipoFicha>(() => tipoInicial(desde));
  // Ficha por sector (25 nov 2026): al elegir «Sector» se descarga la capa de cuadrantes y se calcula el sector de cada
  // obra por su trazo (sectores.ts). Desde ahí, las obras del creador traen `sectores`.
  const [cuadrantes, setCuadrantes] = useState<Cuadrante[] | null>(null);
  const [fallaCuadrantes, setFallaCuadrantes] = useState(false);
  useEffect(() => {
    if (tipo !== 'sector' || cuadrantes) return;
    let vivo = true;
    setFallaCuadrantes(false);
    cargarCuadrantes().then((c) => vivo && setCuadrantes(c), () => vivo && setFallaCuadrantes(true));
    return () => { vivo = false; };
  }, [tipo, cuadrantes]);
  const obras = useMemo(() => (cuadrantes ? conSectores(obrasBase, geometrias, cuadrantes) : obrasBase), [cuadrantes, obrasBase, geometrias]);
  const [filtro, setFiltroCrudo] = useState<FiltroReporte>(() => filtroInicial(obrasBase, tipoInicial(desde), desde));
  const setFiltro = useCallback((f: FiltroReporte) => setFiltroCrudo(soltarColonias(obras, f)), [obras]);
  // Formato (forma de generar la ficha): acomoda hojas, mapa y listado. Si luego se toca una de esas opciones, queda «Personalizado».
  const [formato, setFormato] = useState<FormatoId | 'personalizado'>(() => formatoInicial(tipoInicial(desde)));
  const cambiar = useCallback((x: Partial<OpcionesReporte>) => {
    if (['hojas', 'ordenHojas', 'mapas', 'encuadre', 'colorMapa', 'listado'].some((k) => k in x)) setFormato('personalizado');
    setO((p) => ({ ...p, ...x }));
  }, []);
  const aplicarFormato = (id: FormatoId) => { setFormato(id); setO((p) => FORMATOS.find((f) => f.id === id)!.aplicar(p)); };
  const [paso, setPaso] = useState(0);
  const contenido = useRef<HTMLDivElement>(null);
  const irA = useCallback((i: number) => { setPaso(i); contenido.current?.scrollTo({ top: 0 }); }, []);
  const [busca, setBusca] = useState({ territorio: '', programa: '', obra: '', elegir: '', monto: '' });
  const buscar = (k: keyof typeof busca, v: string) => setBusca((b) => ({ ...b, [k]: v }));
  const [editando, setEditando] = useState<string | null>(null);
  // Lista de revisión (10 dic 2026): todas las obras, sin filtrar; a la derecha, fuera del reporte, qué le falta a cada una.
  const [revision, setRevision] = useState(false);
  const [imagenes, setImagenes] = useState<Record<string, string | null>>({});

  /** Cambiar de tipo: conserva alcaldías, años, estatus y Direcciones Generales; reinicia lo propio de cada tipo y aplica su formato. */
  const cambiarTipo = (t: TipoFicha) => {
    if (t === tipo) return;
    const base = filtroInicial(obras, t, { etapas: filtro.etapas, anios: filtro.anios, dgs: filtro.dgs, obra: filtro.obra });
    setTipo(t);
    // La alcaldía se queda: en UT y colonia es el primer paso; en programa y obra, acota.
    setFiltroCrudo({ ...base, alcaldias: filtro.alcaldias });
    setFormato(formatoInicial(t));
    setO((p) => FORMATOS.find((f) => f.id === formatoInicial(t))!.aplicar({ ...p, titulo: '', lugar: '', ordenHojas: [] }));
    setPaso(0);
    setBusca({ territorio: '', programa: '', obra: '', elegir: '', monto: '' });
  };

  const programasPresentes = useMemo(() => { const hay = new Set(obras.map((x) => x.programa)); return PROGRAMAS.filter((p) => hay.has(p.id)); }, [obras]);
  const falta = faltaElegir(tipo, filtro, programasPresentes.map((p) => p.id));
  const delReporte = useMemo(() => obrasDeFicha(tipo, obras, filtro), [tipo, obras, filtro]);
  const ctx = useMemo(() => contexto(delReporte, filtro), [delReporte, filtro]);
  const a = autos(tipo, delReporte, filtro);
  const titulo = o.titulo.trim() || a.titulo;
  const lugar = o.lugar.trim() || a.lugar;
  const obraSel = tipo === 'obra' ? delReporte[0] : undefined;
  const cerca = useMemo(() => (obraSel ? cercanas(obraSel, obras, o.radio, o.mismoPrograma) : []), [obraSel, obras, o.radio, o.mismoPrograma]);
  // Búfer de la ficha de obra (23 nov 2026): la barra va de 0 (sin búfer: solo la obra) a 5 km. Al volver a «Con búfer»
  // regresa el último radio usado. Pasar de con a sin búfer (o al revés) deja el formato en «Personalizado».
  const radioAntes = useRef(o.radio > 0 ? o.radio : 500);
  const ponerRadio = (v: number) => {
    const r = Math.max(0, Math.min(BUFER_MAX, Math.round(v)));
    if ((r > 0) !== (o.radio > 0)) setFormato('personalizado');
    if (r > 0) radioAntes.current = r;
    cambiar({ radio: r });
  };
  // Metas «por definir»: en la ficha de programa y en la de toda la Ciudad (sin alcaldía elegida), como en el visor.
  const faltan = useMemo(() => ((tipo === 'programa' || tipo === 'ciudad') && !falta ? porDefinirReporte(obras, filtro, tipo) : []), [tipo, falta, obras, filtro]);
  const nFaltan = faltan.reduce((t, x) => t + x.faltan, 0);

  /* ── UT 2024 de las alcaldías elegidas: mapa pequeño (UT y colonia) y contorno de las UT en el mapa impreso ── */
  const conTerritorio = tipo === 'ut' || tipo === 'sector' || tipo === 'colonia';
  const conUts = tipo === 'ut' || tipo === 'colonia';
  const [utsCapa, setUtsCapa] = useState<UtRasgo[]>([]);
  const alcClave = filtro.alcaldias.join('|');
  useEffect(() => {
    let vivo = true;
    if (!conUts || !filtro.alcaldias.length) { setUtsCapa([]); return; }
    cargarUts(filtro.alcaldias).then((u) => vivo && setUtsCapa(u));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conUts, alcClave]);
  // Polígonos para elegir en el mapa pequeño: UT 2024 o, en sector, los cuadrantes de las alcaldías elegidas.
  const capaTerritorio = useMemo<UtRasgo[]>(() => (tipo === 'sector' ? (cuadrantes ?? []).filter((c) => filtro.alcaldias.includes(c.properties.alcaldia)) : utsCapa), [tipo, cuadrantes, filtro.alcaldias, utsCapa]);
  const contornos = useMemo(() => (tipo === 'ut' && filtro.uts.length ? utsCapa.filter((u) => filtro.uts.includes(u.properties.clave))
    : tipo === 'sector' && filtro.sectores.length ? capaTerritorio.filter((u) => filtro.sectores.includes(u.properties.clave)) : []), [tipo, utsCapa, capaTerritorio, filtro.uts, filtro.sectores]);

  /* ── Tamaño y orientación de la hoja ── */
  const medidas = medidasHoja(o.papel, o.orientacion, o.hojaMapa);
  // Ficha de alcaldía: parte de cada obra dentro de las alcaldías elegidas (líneas que cruzan a otra; tramos.ts). Con ella,
  // el monto de Camina libre y Repavimentación se cuenta por el tramo dentro (19 nov 2026), en el reporte y en el Excel.
  const parte = useMemo(() => (tipo === 'alcaldia' && filtro.alcaldias.length ? parteEnAlcaldias(filtro.alcaldias, (a) => ALCALDIA_POR_NOMBRE.get(a)?.anillos, geometrias) : undefined), [tipo, filtro.alcaldias, geometrias]);

  useEffect(() => guardarEstilo(o), [o]);
  useEffect(() => {
    const t = document.title;
    document.title = `${a.ficha} · ${titulo}`;
    return () => { document.title = t; };
  }, [a.ficha, titulo]);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('rp-imprimiendo', 'cr-abierto');
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input, textarea, select')) onCerrar(); };
    window.addEventListener('keydown', esc);
    return () => { html.classList.remove('rp-imprimiendo', 'cr-abierto'); window.removeEventListener('keydown', esc); };
  }, [onCerrar]);

  /* ── Mapas: obra con su radio; o uno con todas, uno por alcaldía o los dos ── */
  const variasAlcaldias = (tipo === 'alcaldia' || tipo === 'programa') && filtro.alcaldias.length >= 2;
  // Números en el mapa (opción): los mismos del listado.
  const numeros = useMemo(() => (o.numerarMapa && tipo !== 'obra' ? numerosListado(delReporte, filtro, o) : undefined), [o, tipo, delReporte, filtro]);
  const pedidos = useMemo(() => {
    const lista: (Omit<MapaHoja, 'imagen'> & { pedido: PedidoMapa; llave: string })[] = [];
    const delMapa = delReporte;
    if (!o.hojas.mapa || !delReporte.length) return lista;
    const base = { geometrias, encuadre: o.encuadre, colorPor: o.colorMapa, color: o.color, base: o.baseMapa, ancho: medidas.mapaPx.ancho, alto: medidas.mapaPx.alto, escala: medidas.mapaPx.escala, numeros };
    // Ajustado a mano: cada mapa guarda su encuadre (clave: su alcaldía o «todas»).
    const mano = (llave: string) => (o.encuadre === 'manual' ? o.encuadresManual[llave] : undefined);
    if (tipo === 'obra') {
      if (!obraSel?.coordenadas) return lista;
      const del = [obraSel, ...cerca.map((x) => x.obra)];
      const pedido: PedidoMapa = { ...base, obras: del, resaltar: [], recortarA: null, cerca: 'obras', foco: { id: obraSel.id, centro: obraSel.coordenadas, radio: o.radio } };
      lista.push({ clave: claveMapa(pedido), titulo: obraSel.titulo, alcaldia: null, obras: del, pedido, llave: 'todas' });
      return lista;
    }
    const cercaDe: PedidoMapa['cerca'] = conTerritorio || !filtro.alcaldias.length ? 'obras' : 'alcaldias';
    const resaltar = filtro.alcaldias.length ? filtro.alcaldias : conTerritorio ? ctx.alcaldias : [];
    if (!variasAlcaldias || o.mapas !== 'por-alcaldia') {
      const una = filtro.alcaldias.length === 1 ? filtro.alcaldias[0] : null;
      const pedido: PedidoMapa = { ...base, obras: delMapa, resaltar, recortarA: tipo === 'alcaldia' ? una : null, cerca: cercaDe, contornos, manual: mano('todas') };
      lista.push({ clave: claveMapa(pedido), titulo: tipo === 'alcaldia' && una ? una : titulo, alcaldia: tipo === 'alcaldia' ? una : null, obras: delMapa, pedido, llave: 'todas' });
    }
    if (variasAlcaldias && o.mapas !== 'uno') {
      for (const al of ordenarAlcaldias(filtro.alcaldias, delReporte, filtro.alcaldias, o.ordenAlcaldias)) {
        const del = delMapa.filter((x) => x.alcaldias.includes(al));
        if (!del.length) continue;
        const pedido: PedidoMapa = { ...base, obras: del, resaltar: [al], recortarA: al, cerca: 'alcaldias', manual: mano(al) };
        lista.push({ clave: claveMapa(pedido), titulo: al, alcaldia: al, obras: del, pedido, llave: al });
      }
    }
    return lista;
  }, [tipo, o.listado.enProyectoMapa, o.hojas.mapa, o.mapas, o.encuadre, o.encuadresManual, o.colorMapa, o.color, o.ordenAlcaldias, o.radio, o.baseMapa, medidas.mapaPx.ancho, medidas.mapaPx.alto, medidas.mapaPx.escala, delReporte, obraSel, cerca, filtro.alcaldias, ctx.alcaldias, variasAlcaldias, geometrias, titulo, contornos, numeros]);
  const [ajustando, setAjustando] = useState<string | null>(null);
  const pedidoAjuste = pedidos.find((p) => p.llave === ajustando);
  const claves = pedidos.map((p) => p.clave).join('§');
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      for (const p of pedidos) {
        if (p.clave in imagenes) continue;
        dibujarMapa(p.pedido).then((img) => vivo && setImagenes((prev) => ({ ...prev, [p.clave]: img })));
      }
    }, 500);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claves]);
  const atribucion = [BASES_MAPA.find((b) => b.id === o.baseMapa)?.atribucion, 'Límites: INEGI, Marco Geoestadístico 2020', contornos.length ? (tipo === 'sector' ? 'Capa de cuadrantes' : 'UT: IECM 2024') : ''].filter(Boolean).join(' · ');
  const mapas: MapaHoja[] = pedidos.map(({ pedido: _p, llave: _l, ...m }) => ({ ...m, imagen: imagenes[m.clave], atribucion }));
  const mapasPendientes = mapas.some((m) => m.imagen === undefined);

  /* ── Vista previa ── */
  const previa = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.6);
  // Hoja del mapa propia y grande (90 × 60 cm…): en pantalla se reduce al ancho de las demás; al imprimir va a su tamaño.
  const anchoVista = medidas.propia ? Math.max(medidas.texto.w, Math.min(medidas.mapa.w, 11)) : Math.max(medidas.texto.w, medidas.mapa.w);
  const zoomMapa = medidas.propia ? Math.min(1, anchoVista / medidas.mapa.w) : 1;
  const anchoHoja = anchoVista * 96;
  useLayoutEffect(() => {
    const el = previa.current;
    if (!el) return;
    const medir = () => setZoom(Math.max(0.25, Math.min(1, (el.clientWidth - 40) / anchoHoja)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [anchoHoja]);
  // Medidas de las hojas en pantalla y al imprimir (las de reporte.css son carta; aquí manda lo elegido).
  const T = medidas.texto, M = medidas.mapa, E = medidas.escala, encima = o.hojaMapa.leyenda === 'encima';
  const n2 = (v: number) => +v.toFixed(3);
  // --hw/--hh: hoja del mapa; --cw/--ch: su parte útil (en pantalla y al imprimir); --e: escala de la leyenda. Con ellas
  // los elementos movidos caen en el mismo lugar en la vista previa y en el PDF (Movible.tsx).
  const cssHoja = `
.cr-hojas .rp-hoja { width: ${T.w}in; min-height: ${T.h}in; }
.cr-hojas .rp-hoja-h { width: ${n2(M.w)}in; height: ${n2(M.h)}in; min-height: ${n2(M.h)}in; --hw: ${n2(M.w)}in; --hh: ${n2(M.h)}in; --cw: ${n2(M.w - 0.8)}in; --ch: ${n2(M.h - 0.8)}in; --e: ${E}; }
.cr-hojas .cr-portada { min-height: ${T.h}in; }
${E > 1 && !medidas.mapaVertical ? `.cr-hojas .rp-hoja-h { grid-template-columns: minmax(0, 1fr) ${n2(2.9 * E)}in; gap: ${n2(0.3 * E)}in; }` : ''}
${medidas.mapaVertical && !encima ? `.cr-hojas .rp-hoja-h { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) ${n2(2.6 * E)}in; gap: ${n2(0.2 * E)}in; }
.cr-hojas .rp-hoja-h .rp-leyenda { display: block; column-count: 3; column-gap: 0.25in; column-fill: auto; border-left: 0; border-top: 6px solid var(--ut-morado); }
.cr-hojas .rp-hoja-h .rp-leyenda > * { break-inside: avoid; }
.cr-hojas .rp-hoja-h .rp-leyenda > .cr-movible { display: block; break-inside: auto; }
.cr-hojas .rp-hoja-h .rp-leyenda > .cr-movible > * { break-inside: avoid; }
.cr-hojas .rp-hoja-h .rp-leyenda h3 { break-after: avoid; }` : ''}
${E > 1 ? `.cr-hojas .rp-hoja-h .rp-leyenda { zoom: ${E}; }
.cr-hojas .rp-hoja-h .cr-atribucion { font-size: ${n2(6 * E)}pt; }` : ''}
${encima ? `.cr-hojas .rp-hoja-h { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }` : ''}
@page { size: ${T.w}in ${T.h}in; }
@page horizontal { size: ${n2(M.w)}in ${n2(M.h)}in; margin: ${MARGEN.arriba}in ${MARGEN.lado}in ${MARGEN.abajo}in; }
${zoomMapa < 1 ? `@media screen { .cr-hojas .rp-hoja-h { zoom: ${zoomMapa.toFixed(4)}; } }` : ''}
@media print {
  .cr-hojas .rp-hoja { width: auto; min-height: 0; }
  .cr-hojas .rp-hoja-h { width: auto; height: ${medidas.util}in; min-height: 0; --cw: ${n2(M.w - 2 * MARGEN.lado)}in; --ch: ${n2(medidas.util - 0.15)}in; }
  .cr-hojas .cr-portada { min-height: ${(T.h - 1.4).toFixed(2)}in; }
}`;
  /* Mover o quitar elementos de la hoja del mapa (19 nov 2026), en la vista previa. */
  const [acomodando, setAcomodando] = useState(false);
  useEffect(() => { if (!o.hojas.mapa || paso !== 1) setAcomodando(false); }, [o.hojas.mapa, paso]);
  const acomodar = useMemo<Acomodar | undefined>(() => (acomodando ? {
    mover: (id, pos) => setO((p) => ({ ...p, hojaMapa: { ...p.hojaMapa, mover: { ...p.hojaMapa.mover, [id]: pos } } })),
    quitar: (id) => setO((p) => ({ ...p, hojaMapa: { ...p.hojaMapa, ocultos: [...new Set([...p.hojaMapa.ocultos, id])] } }))
  } : undefined), [acomodando]);
  const hojaMapa = (x: Partial<HojaMapa>) => cambiar({ hojaMapa: { ...o.hojaMapa, ...x } });
  const empezarAcomodar = () => {
    setAcomodando((v) => !v);
    if (!acomodando) requestAnimationFrame(() => document.querySelector('.cr-hojas .rp-hoja-h')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  // Comentarios de la base (30 nov 2026): se leen una vez; el marcado sin texto propio sale con el de la base.
  const [comBase, setComBase] = useState<Record<string, string>>({});
  const [comProg, setComProg] = useState<ComentarioPrograma[]>([]);
  const [comEstado, setComEstado] = useState<'leyendo' | 'listo' | 'falla'>('leyendo');
  useEffect(() => { let vivo = true; comentariosDeBase().then((l) => { if (!vivo) return; setComEstado(l ? 'listo' : 'falla'); if (l) { setComBase(comentariosPorObra(obrasBase, [...l.obras, ...l.programas.flatMap((x) => (x.clave ? [{ clave: x.clave, texto: x.texto }] : []))])); setComProg(comentariosPorPrograma(obrasBase, l)); } }); return () => { vivo = false; }; }, [obrasBase]);
  const oImpreso = useMemo(() => ({ ...o, comentarios: conComentariosBase(o.comentarios, comBase, comProg) }), [o, comBase, comProg]);
  const vista = useDeferredValue({ tipo, obras: delReporte, filtro, o: oImpreso, mapas, faltan });

  const listo = !falta && delReporte.length > 0;
  const imprimir = () => { guardarEstilo(o); window.print(); };
  const excel = () => descargarXlsx(nombreArchivo(`${a.ficha} ${titulo}`, fechaArchivo()), hojasExcel(tipo, delReporte, filtro, oImpreso,
    parte ? (x: Obra) => complemento(x, parte(x), true) : complemento, faltan, obras, parte ? { monto: parteMonto(parte), nota: NOTA_APROXIMADO } : undefined));
  // Guardar y abrir un reporte (archivo .json en el equipo; 10 nov 2026).
  const [avisoArchivo, setAvisoArchivo] = useState<string | null>(null);
  const guardarReporte = () => {
    const blob = new Blob([reporteAArchivo(tipo, formato, filtro, o)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo(`${a.ficha} ${titulo}`, fechaArchivo()).replace(/\.xlsx$/, '.json');
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setAvisoArchivo('Reporte guardado en Descargas. Para retomarlo, usa «Abrir».');
  };
  // Datos del reporte (7 dic 2026): JSON (tabla) y GeoJSON (con el trazo), solo con los datos elegidos en las opciones.
  const bajar = (texto: string, tipoMime: string, ext: string) => {
    const url = URL.createObjectURL(new Blob([texto], { type: tipoMime }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo(`${a.ficha} ${titulo}`, fechaArchivo()).replace(/\.xlsx$/, ext);
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const metaDatos = () => ({ titulo, ficha: a.ficha, fecha: o.fecha.trim() || fechaHoy(), criterios: frase(tipo, delReporte, filtro, o.conMontos).replace(/^Vas a generar la /, '') });
  const datosArchivo = () => datosReporte(delReporte, filtro, oImpreso, parte ? { monto: parteMonto(parte) } : undefined);
  const bajarJson = () => {
    const d = datosArchivo();
    bajar(jsonReporte(d, metaDatos()), 'application/json', '.datos.json');
    setAvisoArchivo(`Datos en JSON: ${formatoEntero(d.filas.length)} obras con ${d.campos.length} campos (los elegidos en las opciones).`);
  };
  const bajarGeojson = () => {
    const d = datosArchivo();
    const texto = geojsonReporte(d, ordenListado(delReporte, filtro, oImpreso), geometrias, metaDatos());
    bajar(texto, 'application/geo+json', '.geojson');
    const sinUbic = (JSON.parse(texto) as { reporte: { sinUbicacion: number } }).reporte.sinUbicacion;
    setAvisoArchivo(`GeoJSON: ${formatoEntero(d.filas.length)} obras${sinUbic ? ` (${formatoEntero(sinUbic)} sin ubicación, van sin trazo)` : ''}, con los datos elegidos en las opciones.`);
  };
  const abrirReporte = async (f: File) => {
    const r = leerReporteGuardado(await f.text(), obras);
    if (!r) { setAvisoArchivo('Ese archivo no es un reporte guardado desde aquí.'); return; }
    setTipo(r.tipo);
    setFiltroCrudo(soltarColonias(obras, r.filtro));
    setO(r.o);
    setFormato(FORMATOS.some((x) => x.id === r.formato) ? (r.formato as FormatoId) : 'personalizado');
    setBusca({ territorio: '', programa: '', obra: '', elegir: '', monto: '' });
    irA(0);
    setAvisoArchivo(`Abierto «${f.name}», con los datos de hoy.`);
  };
  const deCero = () => { setRevision(false); setFiltroCrudo(filtroInicial(obras, tipo)); setBusca({ territorio: '', programa: '', obra: '', elegir: '', monto: '' }); };

  /* ── Conteos para el paso 1 (respetan los demás filtros) ── */
  // En UT y colonia la alcaldía va primero: su número no depende de la UT o colonia ya marcada.
  const nAlc = useMemo(() => contarPor(obras, conTerritorio ? { ...filtro, uts: [], sectores: [], coloniasReg: [] } : filtro, 'alcaldias', (x) => x.alcaldias), [tipo, obras, filtro]);
  const nEje = useMemo(() => contarPor(obras, filtro, 'ejes', (x) => [ejeDe(x)]), [obras, filtro]);
  const nAnio = useMemo(() => contarPor(obras, filtro, 'anios', (x) => (x.anio != null ? [x.anio] : [])), [obras, filtro]);
  const nEtapa = useMemo(() => contarPor(obras, filtro, 'etapas', (x) => (x.etapa ? [x.etapa] : [])), [obras, filtro]);
  const nDg = useMemo(() => contarPor(obras, filtro, 'dgs', (x) => (x.dg ? [x.dg] : [])), [obras, filtro]);
  const nProg = useMemo(() => contarPor(obras, filtro, 'programas', (x) => [x.programa]), [obras, filtro]);
  // Obras adicionales (23 nov 2026): las «Otras acciones» (programas fuera de los ejes) que caen en el análisis
  // (alcaldía, UT, colonia, Dirección General, año, estatus), prendidas o no; también las quitadas, para volver a ponerlas.
  const adicionales = useMemo<Obra[]>(() => (tipo === 'obra' || tipo === 'programa' ? [] : obras.filter((x) => esOtraAccion(x) && pasa(x, { ...filtro, quitadas: [] }, 'programas'))), [tipo, obras, filtro]);
  const cualTerritorio = tipo === 'ut' ? 'uts' : tipo === 'sector' ? 'sectores' : 'coloniasReg';
  // Capa UT 2024 de las alcaldías elegidas: deja en la lista solo lo que está en ellas (ver territoriosDisponibles).
  const capaUt = useMemo(() => new Map(capaTerritorio.filter((u) => filtro.alcaldias.includes(u.properties.alcaldia)).map((u) => [u.properties.clave, u.properties.alcaldia] as [string, string])), [capaTerritorio, filtro.alcaldias]);
  const territorios = useMemo(() => (conTerritorio && (tipo !== 'sector' || cuadrantes) ? territoriosDisponibles(obras, filtro, cualTerritorio, capaUt) : []), [conTerritorio, tipo, cuadrantes, obras, filtro, cualTerritorio, capaUt]);
  const coloniasDisponibles = useMemo(() => (tipo === 'colonia' ? new Set(territorios.map((c) => c.clave)) : undefined), [tipo, territorios]);
  const anios = useMemo(() => [...new Set(obras.map((x) => x.anio).filter((v): v is number => v != null))].sort(), [obras]);
  // Direcciones Generales de toda la base, de más a menos obras (el orden de los chips no cambia al filtrar).
  const dgsTodas = useMemo(() => porDg(obras).flatMap((x) => (x.dg ? [x.dg] : [])), [obras]);
  const alcaldias = useMemo(() => [...new Set<string>(obras.flatMap((x) => x.alcaldias))].sort((p, q) => p.localeCompare(q, 'es')), [obras]);
  const candidatas = useMemo(() => (falta ? [] : obras.filter((x) => pasa(x, filtro, 'quitadas'))), [falta, obras, filtro]);
  const obrasVistas = useMemo(() => candidatas.filter((x) => !busca.obra.trim() || coincide(`${x.titulo} ${x.colonia ?? ''} ${x.alcaldias.join(' ')} ${x.clave ?? ''}`, busca.obra)), [candidatas, busca.obra]);
  // Ficha de obra: con alcaldía elegida, la lista y el mapa muestran sus obras; sin ella, se busca en toda la Ciudad.
  const obrasAlc = useMemo(() => (tipo !== 'obra' ? [] : filtro.alcaldias.length ? obras.filter((x) => x.alcaldias.some((a) => filtro.alcaldias.includes(a))) : obras), [tipo, obras, filtro.alcaldias]);
  const paraElegir = useMemo(() => (tipo !== 'obra' || (!busca.elegir.trim() && !filtro.alcaldias.length) ? [] : obrasAlc.filter((x) => coincide(`${x.titulo} ${x.colonia ?? ''} ${x.coloniaRegistrada ?? ''} ${x.alcaldias.join(' ')} ${x.clave ?? ''} ${PROGRAMA.get(x.programa)?.corto ?? ''}`, busca.elegir))), [tipo, obrasAlc, busca.elegir, filtro.alcaldias.length]);
  // Mapa pequeño: obras de referencia (UT) o para elegir (colonia), respetando los demás filtros.
  const obrasMapa = useMemo(() => (!conTerritorio ? [] : obras.filter((x) => pasa(x, filtro, cualTerritorio))), [conTerritorio, obras, filtro, cualTerritorio]);
  const conteoUt = useMemo(() => new Map(territorios.map((c) => [c.clave, c.n])), [territorios]);
  const alternarTerritorio = (clave: string) => setFiltro({ ...filtro, [cualTerritorio]: alterna(filtro[cualTerritorio], clave) });
  const corregidas = Object.entries(o.ediciones).filter(([, e]) => hayEdicion(e)).length;
  const nConDetalle = useMemo(() => delReporte.filter(tieneDetalle).length, [delReporte]);
  /* Montos corregidos o escritos a mano (18 nov 2026): solo en lo impreso y el Excel; la base no cambia. */
  const pesos = (n: number) => `$${n.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
  const corregirObra = (id: string, cambio: Partial<EdicionObra>) => cambiar({ ediciones: { ...o.ediciones, [id]: { ...(o.ediciones[id] ?? {}), ...cambio } } });
  const lectorMontos = useMemo(() => montosDelReporte(delReporte, o.ediciones, parteMonto(parte)), [delReporte, o.ediciones, parte]);
  const montosCorregidos = useMemo(() => delReporte.filter((x) => leerMonto(o.ediciones[x.id]?.monto) != null).length, [delReporte, o.ediciones]);
  const obrasMonto = useMemo(() => (!o.conMontos ? [] : delReporte.filter((x) => !busca.monto.trim() || coincide(`${o.ediciones[x.id]?.nombre ?? ''} ${x.titulo} ${x.colonia ?? ''} ${x.clave ?? ''} ${PROGRAMA.get(x.programa)?.corto ?? ''}`, busca.monto))), [o.conMontos, delReporte, busca.monto, o.ediciones]);
  const programasMonto = useMemo(() => (!o.conMontos ? [] : ordenarProgramas(ctx.programas, delReporte, o.ordenProgramas).map((id) => ({ id, nombre: PROGRAMA.get(id)?.nombre ?? id, otras: esOtraAccion({ programa: id }), suma: sumaMontos(delReporte.filter((x) => x.programa === id), lectorMontos.de) }))), [o.conMontos, ctx.programas, delReporte, o.ordenProgramas, lectorMontos]);
  // Lo que saldría sin escribir el total: la suma por programa (con los de programa escritos) o la de las obras.
  const totalSinEscribir = useMemo(() => montoTotalReporte({ totalesMonto: { ...o.totalesMonto, total: '' } }, delReporte.filter((x) => !esOtraAccion(x)), lectorMontos.de).total, [o.totalesMonto, delReporte, lectorMontos]);
  const totalProgramas = (id: string, valor: string) => cambiar({ totalesMonto: { ...o.totalesMonto, programas: { ...o.totalesMonto.programas, [id]: valor } } });
  const territoriosVistos = territorios.filter((c) => coincide(`${c.nombre} ${c.alcaldia}`, busca.territorio));

  /* ── Secciones del paso 1 ── */
  const secAlcaldias = (principal: boolean, nota: string, titulo = 'Alcaldías') => (
    <Seccion key="alc" principal={principal} titulo={titulo} nota={nota} acciones={filtro.alcaldias.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, alcaldias: [] })}>{principal ? 'Quitar' : 'Todas'}</button>}>
      <div className="cr-chips">
        {alcaldias.map((x) => <Chip key={x} activo={filtro.alcaldias.includes(x)} n={nAlc.get(x) ?? 0} onClick={() => setFiltro({ ...filtro, alcaldias: alterna(filtro.alcaldias, x) })}>{x}</Chip>)}
      </div>
    </Seccion>
  );
  const tituloTerritorio = tipo === 'ut' ? '2. Unidades Territoriales (IECM 2024)' : tipo === 'sector' ? '2. Cuadrantes' : '2. Colonias (como se capturaron)';
  const secTerritorio = !filtro.alcaldias.length ? (
    <Seccion key="terr" principal titulo={tituloTerritorio}>
      <p className="cr-paso-espera">Elige arriba la alcaldía y aquí aparecen {tipo === 'ut' ? 'sus Unidades Territoriales' : tipo === 'sector' ? 'sus cuadrantes' : 'sus colonias'}, en lista y en un mapa para marcarlas con un clic.</p>
    </Seccion>
  ) : tipo === 'sector' && !cuadrantes ? (
    <Seccion key="terr" principal titulo={tituloTerritorio}>
      <p className="cr-paso-espera">{fallaCuadrantes ? 'No se pudo cargar la capa de cuadrantes. Revisa la conexión y vuelve a elegir «Cuadrante».' : 'Cargando los cuadrantes y ubicando cada obra en su cuadrante…'}</p>
    </Seccion>
  ) : (
    <Seccion key="terr" principal titulo={tituloTerritorio}
      nota={tipo === 'ut'
        ? `Entran las obras cuyo trazo cae en la UT (por su ubicación). ${formatoEntero(territorios.length)} UT con obras${filtro.alcaldias.length ? ' en las alcaldías elegidas' : ''}.`
        : tipo === 'sector'
        ? `Entran las obras cuyo trazo cae en el cuadrante (por su ubicación; una línea cuenta en cada cuadrante que recorre). ${formatoEntero(territorios.filter((c) => c.clave !== SIN_SECTOR).length)} cuadrantes con obras en las alcaldías elegidas.`
        : `Entran las obras con esa colonia capturada en SIG SOBSE o SICOPS, aunque su punto caiga en otra. ${formatoEntero(territorios.length)} colonias con obras${filtro.alcaldias.length ? ' en las alcaldías elegidas' : ''}.`}
      acciones={filtro[cualTerritorio].length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, [cualTerritorio]: [] })}>Quitar ({filtro[cualTerritorio].length})</button>}>
      <MapaElegir modo={tipo === 'ut' ? 'ut' : tipo === 'sector' ? 'sector' : 'colonia'} alcaldias={filtro.alcaldias} uts={capaTerritorio} obras={obrasMapa} conteo={conteoUt} elegidos={filtro[cualTerritorio]} onElegir={alternarTerritorio} color={o.color} disponibles={coloniasDisponibles} />
      <div className="cr-buscar">
        <input type="search" placeholder={tipo === 'ut' ? 'Buscar UT (sto, pblo, u hab…)' : tipo === 'sector' ? 'Buscar cuadrante o sector' : 'Buscar colonia (sto, pblo, u hab…)'} value={busca.territorio} onChange={(e) => buscar('territorio', e.target.value)} />
        {busca.territorio.trim() && territoriosVistos.length > 0 && territoriosVistos.length <= 40 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, [cualTerritorio]: [...new Set([...filtro[cualTerritorio], ...territoriosVistos.map((c) => c.clave)])] })}>Marcar estas {territoriosVistos.length}</button>}
      </div>
      {filtro[cualTerritorio].length > 0 && (
        <div className="cr-chips cr-elegidos">
          {territorios.filter((c) => filtro[cualTerritorio].includes(c.clave)).map((c) => <Chip key={c.clave} activo n={c.n} onClick={() => setFiltro({ ...filtro, [cualTerritorio]: filtro[cualTerritorio].filter((x) => x !== c.clave) })} titulo="Quitar">{c.nombre}</Chip>)}
        </div>
      )}
      <div className="cr-lista cr-lista-alta">
        {territoriosVistos.slice(0, MAX_LISTA).map((c) => (
          <Casilla key={c.clave} marcada={filtro[cualTerritorio].includes(c.clave)} onCambio={() => alternarTerritorio(c.clave)}>
            {c.nombre} <b className="cr-n">{c.n}</b><small>{c.alcaldia}</small>
          </Casilla>
        ))}
        {territoriosVistos.length > MAX_LISTA && <p className="cr-nota">Se muestran {MAX_LISTA} de {formatoEntero(territoriosVistos.length)}. Escribe para encontrarla o márcala en el mapa.</p>}
        {!territoriosVistos.length && <p className="cr-nota">Ninguna coincide.</p>}
      </div>
    </Seccion>
  );
  const secProgramas = (principal: boolean) => (
    <Seccion key="prog" principal={principal} titulo="Programas"
      nota={principal ? 'Elige uno o varios programas. El número respeta los demás filtros.' : 'Arrancan marcados (salvo «Otras obras», que se prenden en «Obras adicionales»). Desmarcar quita. El número respeta los demás filtros.'}
      acciones={<span className="cr-acciones-mini"><button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, programasFuera: [] })}>Todos</button><button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, programasFuera: programasPresentes.map((p) => p.id) })}>Ninguno</button></span>}>
      <div className="cr-buscar"><input type="search" placeholder="Buscar programa" value={busca.programa} onChange={(e) => buscar('programa', e.target.value)} /></div>
      <div className="cr-lista cr-lista-alta">
        {[...EJES.map((e) => ({ n: e.n, nombre: `${e.n}. ${e.nombre}`, color: e.color })), { n: 0, nombre: OTRAS.nombre, color: OTRAS.color }].map((eje) => {
          const del = programasPresentes.filter((p) => (lugarDe(p.id).eje?.n ?? 0) === eje.n && coincide(p.nombre, busca.programa));
          if (!del.length) return null;
          const todos = del.every((p) => !filtro.programasFuera.includes(p.id));
          return (
            <div key={eje.n} className="cr-grupo-prog">
              <Casilla marcada={todos} onCambio={(v) => setFiltro({ ...filtro, programasFuera: v ? filtro.programasFuera.filter((x) => !del.some((p) => p.id === x)) : [...new Set([...filtro.programasFuera, ...del.map((p) => p.id)])] })}>
                <b className="cr-eje-tit" style={{ color: eje.color }}>{eje.nombre}</b>
              </Casilla>
              {del.map((p) => (
                <Casilla key={p.id} marcada={!filtro.programasFuera.includes(p.id)} onCambio={() => setFiltro({ ...filtro, programasFuera: alterna(filtro.programasFuera, p.id) })}>
                  <i className="cr-color" style={{ background: p.color }} aria-hidden="true" />{p.nombre} <b className="cr-n" data-cero={!nProg.get(p.id) || undefined}>{nProg.get(p.id) ?? 0}</b>
                </Casilla>
              ))}
            </div>
          );
        })}
      </div>
    </Seccion>
  );
  const secEjes = (
    <Seccion key="ejes" titulo="Ejes" acciones={filtro.ejes.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, ejes: [] })}>Todos</button>}>
      <div className="cr-chips">{EJES_FILTRO.map((e) => <Chip key={e.n} activo={filtro.ejes.includes(e.n)} n={nEje.get(e.n) ?? 0} color={e.color} onClick={() => setFiltro({ ...filtro, ejes: alterna(filtro.ejes, e.n) })}>{e.n ? `${e.n}. ${e.nombre}` : e.nombre}</Chip>)}</div>
    </Seccion>
  );
  const secAnios = (
    <Seccion key="anios" titulo="Años" nota="Sin marcar entran todas, también las obras sin año." acciones={filtro.anios.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, anios: [] })}>Todos</button>}>
      <div className="cr-chips">{anios.map((x) => <Chip key={x} activo={filtro.anios.includes(x)} n={nAnio.get(x) ?? 0} onClick={() => setFiltro({ ...filtro, anios: alterna(filtro.anios, x) })}>{x}</Chip>)}</div>
    </Seccion>
  );
  const secEstatus = (
    <Seccion key="est" titulo="Estatus" acciones={filtro.etapas.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, etapas: [] })}>Todos</button>}>
      <div className="cr-chips">{ETAPAS_REPORTE.map((e) => <Chip key={e.id} activo={filtro.etapas.includes(e.id)} n={nEtapa.get(e.id) ?? 0} color={e.color} onClick={() => setFiltro({ ...filtro, etapas: alterna(filtro.etapas, e.id) as Etapa[] })}>{e.nombre}</Chip>)}</div>
    </Seccion>
  );
  const secDgs = (
    <Seccion key="dgs" titulo="Dirección General" nota="Elige una o varias. Sin marcar entran todas."
      acciones={filtro.dgs.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, dgs: [] })}>Todas</button>}>
      <div className="cr-chips">{dgsTodas.map((d) => <Chip key={d.clave} activo={filtro.dgs.includes(d.clave)} n={nDg.get(d.clave) ?? 0} color={d.color} titulo={d.nombre} onClick={() => setFiltro({ ...filtro, dgs: alterna(filtro.dgs, d.clave) })}>{d.corto}</Chip>)}</div>
    </Seccion>
  );
  const secObras = (
    <Seccion key="obras" titulo="Obras una por una" nota="Quitar una la saca del reporte. «Corregir» cambia nombre, colonia o alcaldía solo en lo impreso; los filtros y las bases no cambian."
      acciones={(filtro.quitadas.length > 0 || corregidas > 0) && <span className="cr-acciones-mini">{filtro.quitadas.length > 0 && <button type="button" className="cr-link" onClick={() => setFiltro({ ...filtro, quitadas: [] })}>Volver a poner {filtro.quitadas.length}</button>}{corregidas > 0 && <button type="button" className="cr-link" onClick={() => cambiar({ ediciones: {} })}>Deshacer {corregidas} {corregidas === 1 ? 'corrección' : 'correcciones'}</button>}</span>}>
      <div className="cr-buscar"><input type="search" placeholder={`Buscar entre ${formatoEntero(candidatas.length)} obras (nombre, colonia, clave)`} value={busca.obra} onChange={(e) => buscar('obra', e.target.value)} /></div>
      <div className="cr-lista cr-lista-alta">
        {obrasVistas.slice(0, MAX_LISTA).map((x) => {
          const e = o.ediciones[x.id] ?? {};
          const abierta = editando === x.id;
          return (
            <div key={x.id} className="cr-obra" data-corregida={hayEdicion(e) || undefined}>
              <div className="cr-obra-fila">
                <Casilla marcada={!filtro.quitadas.includes(x.id)} onCambio={() => setFiltro({ ...filtro, quitadas: alterna(filtro.quitadas, x.id) })}>
                  {e.nombre?.trim() || x.titulo}<small>{PROGRAMA.get(x.programa)?.corto ?? x.programa} · {e.alcaldia?.trim() || x.alcaldias[0] || 'Sin alcaldía'}</small>
                </Casilla>
                <button type="button" className="cr-icono" onClick={() => setEditando(abierta ? null : x.id)} aria-expanded={abierta} title="Corregir solo en este reporte"><Pencil size={14} aria-hidden="true" /><span className="cr-oculto">Corregir</span></button>
              </div>
              {abierta && (
                <div className="cr-edicion">
                  {([['nombre', 'Nombre', x.titulo], ['colonia', 'Colonia', x.colonia ?? 'Sin colonia'], ['alcaldia', 'Alcaldía', x.alcaldias[0] ?? 'Sin alcaldía'],
                    ...(o.conMontos ? [['monto', 'Monto (pesos)', montoDe(x) != null ? pesos(montoDe(x)!) : 'Sin monto registrado']] : [])] as [keyof EdicionObra, string, string][]).map(([k, et, ph]) => (
                    <label key={k}><span>{et}</span><input value={e[k] ?? ''} placeholder={ph} inputMode={k === 'monto' ? 'decimal' : undefined} aria-invalid={(k === 'monto' && montoInvalido(e.monto)) || undefined} onChange={(ev) => cambiar({ ediciones: { ...o.ediciones, [x.id]: { ...e, [k]: ev.target.value } } })} />
                      {k === 'monto' && montoInvalido(e.monto) && <small className="cr-monto-mal">Escribe solo la cantidad, por ejemplo 1500000 o $1,500,000.50</small>}</label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {obrasVistas.length > MAX_LISTA && <p className="cr-nota">Se muestran {MAX_LISTA} de {formatoEntero(obrasVistas.length)}. Escribe para encontrar una obra.</p>}
        {!obrasVistas.length && <p className="cr-nota">{falta ? 'Primero elige lo de arriba.' : 'Ninguna obra coincide.'}</p>}
      </div>
    </Seccion>
  );
  const secMontos = (
    <Seccion key="montos" titulo="Montos" nota={tipo === 'obra' ? 'Monto de inversión registrado de la obra (SIG SOBSE).' : 'Monto de inversión registrado por obra (SIG SOBSE) y su total.'}>
      <Casilla marcada={o.conMontos} onCambio={(v) => cambiar({ conMontos: v })}>{tipo === 'obra' ? 'Con monto' : 'Con montos'}</Casilla>
      {o.conMontos && tipo !== 'obra' && !falta && (
        <div className="cr-montos">
          <p className="cr-nota">Lo que corrijas o escribas aquí vale solo para este reporte (PDF y Excel): la base no cambia. Vacío = el monto registrado.</p>
          <Plegable titulo="Corregir montos de obras" resumen={montosCorregidos ? `${formatoEntero(montosCorregidos)} ${montosCorregidos === 1 ? 'obra corregida' : 'obras corregidas'}` : 'el monto de cada obra'}>
            <div className="cr-buscar"><input type="search" placeholder={`Buscar entre ${formatoEntero(delReporte.length)} obras (nombre, colonia, programa, clave)`} value={busca.monto} onChange={(e) => buscar('monto', e.target.value)} /></div>
            <div className="cr-lista cr-lista-alta">
              {obrasMonto.slice(0, MAX_LISTA).map((x) => {
                const e = o.ediciones[x.id] ?? {};
                const r = montoDe(x);
                const mal = montoInvalido(e.monto);
                return (
                  <label key={x.id} className="cr-monto-fila" data-corregida={leerMonto(e.monto) != null || undefined}>
                    <span>{e.nombre?.trim() || x.titulo}<small>{PROGRAMA.get(x.programa)?.corto ?? x.programa} · {r != null ? `registrado ${pesos(r)}` : 'sin monto registrado'}{lectorMontos.recortada(x) ? ` · cuenta ${pesos(Math.round(lectorMontos.de(x)!))} por su tramo en la alcaldía` : ''}{x.pueblo ? ` · del pueblo ${x.pueblo.nombre} completo` : ''}</small></span>
                    <input value={e.monto ?? ''} placeholder={r != null ? 'Igual al registrado' : 'Sin monto'} inputMode="decimal" aria-label={`Monto de ${x.titulo}`} aria-invalid={mal || undefined} onChange={(ev) => corregirObra(x.id, { monto: ev.target.value })} />
                    {mal && <small className="cr-monto-mal">Escribe solo la cantidad, por ejemplo 1500000 o $1,500,000.50</small>}
                  </label>
                );
              })}
              {obrasMonto.length > MAX_LISTA && <p className="cr-nota">Se muestran {MAX_LISTA} de {formatoEntero(obrasMonto.length)}. Escribe para encontrar una obra.</p>}
              {!obrasMonto.length && <p className="cr-nota">Ninguna obra coincide.</p>}
            </div>
            {montosCorregidos > 0 && <button type="button" className="cr-link" onClick={() => cambiar({ ediciones: Object.fromEntries((Object.entries(o.ediciones) as [string, EdicionObra][]).map(([id, e]) => [id, { ...e, monto: '' }])) })}>Volver a los montos registrados</button>}
          </Plegable>
          <Casilla marcada={o.totalesMonto.activo} onCambio={(v) => cambiar({ totalesMonto: { ...o.totalesMonto, activo: v } })}
            nota="El total del reporte y el de cada programa. Vacío = la suma de sus obras; los de alcaldía, Dirección General o año siempre se suman.">Cambiar los montos totales</Casilla>
          {o.totalesMonto.activo && (
            <div className="cr-montos-totales">
              <label className="cr-monto-fila cr-monto-total" data-corregida={leerMonto(o.totalesMonto.total) != null || undefined}>
                <span>Monto total del reporte<small>{montoInvalido(o.totalesMonto.total) ? '' : `suma: ${pesos(totalSinEscribir)}`}</small></span>
                <input value={o.totalesMonto.total} placeholder="Igual a la suma" inputMode="decimal" aria-invalid={montoInvalido(o.totalesMonto.total) || undefined} onChange={(ev) => cambiar({ totalesMonto: { ...o.totalesMonto, total: ev.target.value } })} />
                {montoInvalido(o.totalesMonto.total) && <small className="cr-monto-mal">Escribe solo la cantidad, por ejemplo 250000000</small>}
              </label>
              <p className="cr-subtitulo">Por programa</p>
              <div className="cr-lista cr-lista-alta">
                {programasMonto.map((g) => {
                  const v = o.totalesMonto.programas[g.id] ?? '';
                  const mal = montoInvalido(v);
                  return (
                    <label key={g.id} className="cr-monto-fila" data-corregida={leerMonto(v) != null || undefined}>
                      <span>{g.nombre}<small>{g.otras ? 'obra adicional · ' : ''}{g.suma.conMonto ? `suma: ${pesos(g.suma.total)}` : 'sin monto registrado'}</small></span>
                      <input value={v} placeholder={g.suma.conMonto ? 'Igual a la suma' : 'Sin monto'} inputMode="decimal" aria-label={`Monto total de ${g.nombre}`} aria-invalid={mal || undefined} onChange={(ev) => totalProgramas(g.id, ev.target.value)} />
                      {mal && <small className="cr-monto-mal">Escribe solo la cantidad</small>}
                    </label>
                  );
                })}
              </div>
              {(o.totalesMonto.total.trim() || (Object.values(o.totalesMonto.programas) as string[]).some((x) => x.trim())) && (
                <button type="button" className="cr-link" onClick={() => cambiar({ totalesMonto: { ...o.totalesMonto, total: '', programas: {} } })}>Borrar los totales escritos</button>
              )}
            </div>
          )}
        </div>
      )}
    </Seccion>
  );
  const secElegirObra = (
    <Seccion key="elegir" principal titulo="Obra" nota={filtro.alcaldias.length ? `Elígela en el mapa o en la lista (${formatoEntero(obrasAlc.length)} obras en ${filtro.alcaldias.join(', ')}), o búscala por nombre, colonia, programa o clave.` : 'Búscala por nombre, colonia, alcaldía, programa o clave, o elige arriba la alcaldía para verla en el mapa.'}>
      {obraSel && (
        <div className="cr-obra-elegida">
          <b>{obraSel.titulo}</b>
          <small>{PROGRAMA.get(obraSel.programa)?.nombre ?? obraSel.programa} · {obraSel.alcaldias.join(', ') || 'Sin alcaldía'}{obraSel.colonia ? ` · ${obraSel.colonia}` : ''}</small>
          {!obraSel.coordenadas && <small className="cr-aviso">Sin ubicación: la ficha no lleva mapa ni obras cercanas.</small>}
        </div>
      )}
      {filtro.alcaldias.length > 0 && <MapaElegir modo="obra" alcaldias={filtro.alcaldias} uts={[]} obras={obrasAlc} elegidos={filtro.obra ? [filtro.obra] : []} onElegir={(id) => setFiltro({ ...filtro, obra: id })} color={o.color} />}
      <div className="cr-buscar"><input type="search" placeholder="Escribe el nombre de la obra…" value={busca.elegir} onChange={(e) => buscar('elegir', e.target.value)} /></div>
      <div className="cr-lista cr-lista-alta">
        {paraElegir.slice(0, MAX_LISTA).map((x) => (
          <label key={x.id} className="cr-casilla">
            <input type="radio" name="obra-elegida" checked={filtro.obra === x.id} onChange={() => setFiltro({ ...filtro, obra: x.id })} />
            <span>{x.titulo}<small>{PROGRAMA.get(x.programa)?.corto ?? x.programa} · {x.alcaldias[0] ?? 'Sin alcaldía'}{x.colonia ? ` · ${x.colonia}` : ''}</small></span>
          </label>
        ))}
        {paraElegir.length > MAX_LISTA && <p className="cr-nota">Se muestran {MAX_LISTA} de {formatoEntero(paraElegir.length)}. Escribe para acotar o elígela en el mapa.</p>}
        {busca.elegir.trim() && !paraElegir.length && <p className="cr-nota">Ninguna obra coincide.</p>}
      </div>
    </Seccion>
  );
  // Lo que se usa poco (programas uno por uno, ejes, quitar obras) va plegado, con un resumen de lo elegido (10 nov 2026).
  const resumenMas = [
    `${formatoEntero(ctx.programas.length)} ${ctx.programas.length === 1 ? 'programa' : 'programas'}`,
    filtro.ejes.length ? `${filtro.ejes.length} ${filtro.ejes.length === 1 ? 'eje' : 'ejes'}` : 'todos los ejes',
    filtro.quitadas.length ? `${filtro.quitadas.length} ${filtro.quitadas.length === 1 ? 'obra quitada' : 'obras quitadas'}` : 'sin obras quitadas'
  ].join(' · ');
  const masTerritorial = <Plegable key="mas" titulo="Programas, ejes y obras una por una" resumen={resumenMas}>{secProgramas(false)}{secEjes}{secObras}</Plegable>;
  // Obras adicionales (23 nov 2026): prender o apagar las «Otras acciones» del análisis, todas, por programa o una por una.
  // Prendidas (26 nov 2026): no entran al total ni al monto; las que tienen Dirección General salen en su DG y las demás, en «Otras acciones».
  const programasOtras = programasPresentes.filter((p) => esOtraAccion({ programa: p.id })).map((p) => p.id);
  const progAdic = ordenarProgramas([...new Set<string>(adicionales.map((x) => x.programa))], adicionales, 'obras');
  const adicDentro = adicionales.filter((x) => !filtro.programasFuera.includes(x.programa) && !filtro.quitadas.includes(x.id));
  const idsAdic = new Set(adicionales.map((x) => x.id));
  const ponerAdicionales = (si: boolean) => setFiltro({
    ...filtro,
    programasFuera: si ? filtro.programasFuera.filter((p) => !programasOtras.includes(p)) : [...new Set([...filtro.programasFuera, ...programasOtras])],
    quitadas: si ? filtro.quitadas.filter((id) => !idsAdic.has(id)) : filtro.quitadas
  });
  const alternarProgAdic = (p: string, si: boolean) => setFiltro({
    ...filtro,
    programasFuera: si ? filtro.programasFuera.filter((x) => x !== p) : [...filtro.programasFuera, p],
    quitadas: si ? filtro.quitadas.filter((id) => !adicionales.some((y) => y.id === id && y.programa === p)) : filtro.quitadas
  });
  // Una obra de un programa apagado: se prende el programa solo con esa obra.
  const alternarAdicional = (x: Obra) => {
    if (!filtro.programasFuera.includes(x.programa)) return setFiltro({ ...filtro, quitadas: alterna(filtro.quitadas, x.id) });
    const otras = adicionales.filter((y) => y.programa === x.programa && y.id !== x.id).map((y) => y.id);
    setFiltro({ ...filtro, programasFuera: filtro.programasFuera.filter((p) => p !== x.programa), quitadas: [...new Set([...filtro.quitadas.filter((id) => id !== x.id), ...otras])] });
  };
  const secAdicionales = (
    <Seccion key="adic" titulo="Obras adicionales (Otras obras)"
      nota="Programas fuera de los ejes del informe (Obras adicionales, Balizamiento de vialidades, Mantenimiento a UTOPÍAS…). Solo salen las del análisis que elegiste. Prendidas no entran al total ni al monto: las que tienen Dirección General salen en su DG y las demás, en «Otras obras»."
      acciones={adicionales.length > 0 && <span className="cr-acciones-mini"><button type="button" className="cr-link" onClick={() => ponerAdicionales(true)}>Todas</button><button type="button" className="cr-link" onClick={() => ponerAdicionales(false)}>Ninguna</button></span>}>
      {falta ? <p className="cr-nota">Salen cuando completas el análisis: {falta.charAt(0).toLowerCase() + falta.slice(1)}</p>
        : !adicionales.length ? <p className="cr-nota">En este análisis no hay obras adicionales.</p>
          : <>
            <Opciones nombre="Obras adicionales" valor={adicDentro.length ? 'si' : 'no'} onCambio={(v: 'si' | 'no') => ponerAdicionales(v === 'si')} opciones={[
              { id: 'no', nombre: 'Apagadas', nota: 'no salen en el reporte' },
              { id: 'si', nombre: 'Prendidas', nota: 'salen en el resumen (en su Dirección General), el listado, el mapa y el Excel, aparte del total' }
            ]} />
            <p className="cr-nota"><b>{formatoEntero(adicionales.length)}</b> {adicionales.length === 1 ? 'obra adicional' : 'obras adicionales'} en este análisis · <b>{formatoEntero(adicDentro.length)}</b> en el reporte</p>
            <div className="cr-lista cr-lista-alta cr-adicionales">
              {progAdic.map((p) => {
                const lista = adicionales.filter((x) => x.programa === p);
                const fuera = filtro.programasFuera.includes(p);
                return (
                  <div key={p} className="cr-grupo-prog">
                    <Casilla marcada={!fuera && lista.some((x) => !filtro.quitadas.includes(x.id))} onCambio={(v) => alternarProgAdic(p, v)}>
                      <i className="cr-color" style={{ background: PROGRAMA.get(p)?.color }} aria-hidden="true" /><b>{PROGRAMA.get(p)?.nombre ?? p}</b> <b className="cr-n">{lista.length}</b>
                    </Casilla>
                    {lista.map((x) => (
                      <Casilla key={x.id} marcada={!fuera && !filtro.quitadas.includes(x.id)} onCambio={() => alternarAdicional(x)}>
                        {o.ediciones[x.id]?.nombre?.trim() || x.titulo}<small>{[x.dg ?? 'Sin DG', x.alcaldias.join(', ') || 'Sin alcaldía', x.colonia].filter(Boolean).join(' · ')}</small>
                      </Casilla>
                    ))}
                  </div>
                );
              })}
            </div>
          </>}
    </Seccion>
  );
  // Búfer de la ficha de obra (23 nov 2026): en el paso 1, debajo de la obra elegida (ahí abre «Crear ficha»), y en el paso 3.
  const secBufer = (
    <Seccion key="bufer" titulo="Análisis de la obra" nota="Con búfer: la obra y las que caen dentro del círculo (distancia en línea recta entre puntos de referencia). Sin búfer: solo la obra.">
      <Opciones nombre="Análisis" valor={o.radio > 0 ? 'con' : 'sin'} onCambio={(v: 'con' | 'sin') => ponerRadio(v === 'sin' ? 0 : radioAntes.current)} opciones={[
        { id: 'con', nombre: 'Con búfer', nota: 'la obra y sus obras cercanas, con el círculo en el mapa' },
        { id: 'sin', nombre: 'Sin búfer', nota: 'solo la obra: sin círculo, sin obras cercanas y el mapa de cerca' }
      ]} />
      <div className="cr-bufer">
        <label className="cr-bufer-cab" htmlFor="cr-bufer"><span>Búfer</span><b>{o.radio > 0 ? textoRadio(o.radio) : 'Sin búfer'}</b></label>
        <input id="cr-bufer" type="range" min={0} max={BUFER_MAX} step={BUFER_PASO} value={Math.min(Math.max(o.radio, 0), BUFER_MAX)}
          onChange={(e) => ponerRadio(Number(e.target.value))} aria-valuetext={o.radio > 0 ? textoRadio(o.radio) : 'sin búfer'} />
        <div className="cr-bufer-escala"><span>Sin búfer</span><span>{textoRadio(BUFER_MAX)}</span></div>
      </div>
      {o.radio > 0 && <Opciones nombre="Radios comunes" valor={o.radio} onCambio={(v: number) => ponerRadio(v)} opciones={RADIOS.map((r) => ({ id: r, nombre: textoRadio(r) }))} />}
      {o.radio > 0 && <Casilla marcada={o.mismoPrograma} onCambio={(v) => cambiar({ mismoPrograma: v })}>Solo obras del mismo programa</Casilla>}
      {obraSel && <p className="cr-nota">{!obraSel.coordenadas ? 'La obra no tiene ubicación registrada.'
        : o.radio > 0 ? `${formatoEntero(cerca.length)} ${cerca.length === 1 ? 'obra' : 'obras'} a ${textoRadio(o.radio)} o menos.`
          : 'Sin búfer: el reporte lleva solo la obra; el mapa se acerca a ella y no va la hoja «Obras cercanas».'}</p>}
    </Seccion>
  );
  // Obras sin alcances de obra (7 dic 2026): cuántas y cuáles hay en lo elegido; la casilla deja solo esas en el reporte.
  const conOSinAlcances = obras.filter((x) => pasa(x, filtro, 'alcances'));
  const sinAlcances = conOSinAlcances.filter((x) => !x.alcances.length);
  const sinAlcPorPrograma = [...sinAlcances.reduce((m, x) => m.set(x.programa, [...(m.get(x.programa) ?? []), x]), new Map<string, Obra[]>())].sort((p, q) => q[1].length - p[1].length);
  const secAlcances = (
    <Seccion key="alc" titulo="Alcances de obra"
      nota={sinAlcances.length ? `${formatoEntero(sinAlcances.length)} de ${formatoEntero(conOSinAlcances.length)} obras de lo elegido no tienen alcances de obra registrados.` : `Las ${formatoEntero(conOSinAlcances.length)} obras de lo elegido tienen alcances de obra registrados.`}>
      <Opciones nombre="Obras del reporte" valor={filtro.sinAlcances ? 'solo' : revision ? 'lista' : 'todas'}
        onCambio={(v: 'todas' | 'solo' | 'lista') => { setRevision(v === 'lista'); setFiltro({ ...filtro, sinAlcances: v === 'solo' }); }} opciones={[
          { id: 'todas', nombre: 'Todas las obras' },
          { id: 'solo', nombre: 'Solo las obras sin alcances', deshabilitada: !sinAlcances.length && !filtro.sinAlcances, nota: 'El reporte (PDF, Excel, JSON y GeoJSON) lleva solo esas obras, para saber cuáles faltan.' },
          { id: 'lista', nombre: 'Todas, con lista de revisión', nota: 'El reporte lleva todas las obras, sin filtrar. A la derecha, fuera del reporte, sale la lista con lo que le falta a cada una.' }
        ]} />
      {sinAlcances.length > 0 && (
        <Plegable titulo="Ver cuáles" resumen={sinAlcPorPrograma.slice(0, 3).map(([p, l]) => `${PROGRAMA.get(p)?.corto ?? p} ${formatoEntero(l.length)}`).join(' · ') + (sinAlcPorPrograma.length > 3 ? ' · …' : '')}>
          <div className="cr-lista cr-lista-alta">
            {sinAlcPorPrograma.map(([p, l]) => (
              <div key={p} className="cr-sin-alcances">
                <p className="cr-subtitulo">{PROGRAMA.get(p)?.nombre ?? p} · {formatoEntero(l.length)}</p>
                <ul>{l.slice(0, MAX_LISTA).map((x) => <li key={x.id}>{x.titulo}<small> · {x.alcaldias[0] ?? 'Sin alcaldía'}{x.dg ? ` · ${x.dg}` : ''}{x.anio ? ` · ${x.anio}` : ''}</small></li>)}</ul>
                {l.length > MAX_LISTA && <p className="cr-nota">… y {formatoEntero(l.length - MAX_LISTA)} más (usa «Solo las obras sin alcances» y el Excel para verlas todas).</p>}
              </div>
            ))}
          </div>
        </Plegable>
      )}
    </Seccion>
  );
  const paso1: Record<TipoFicha, React.ReactNode[]> = {
    ciudad: [secAnios, secEstatus, secDgs, secAlcances, secAdicionales, masTerritorial, secMontos],
    alcaldia: [secAlcaldias(true, 'Elige una o varias. Entra la obra que toca alguna alcaldía elegida.'), secAnios, secEstatus, secDgs, secAlcances, secAdicionales, masTerritorial, secMontos],
    programa: [secProgramas(true), secAlcaldias(false, 'Sin marcar: toda la Ciudad. Al marcar, solo las obras que tocan esas alcaldías.'), secAnios, secEstatus, secDgs, secAlcances,
      <Plegable key="mas" titulo="Obras una por una" resumen={filtro.quitadas.length ? `${filtro.quitadas.length} quitadas` : 'quitar o corregir obras solo en lo impreso'}>{secObras}</Plegable>, secMontos],
    ut: [secAlcaldias(true, 'Primero la alcaldía (una o varias); luego, abajo, sus Unidades Territoriales.', '1. Alcaldía'), secTerritorio, secAnios, secEstatus, secDgs, secAlcances, secAdicionales, masTerritorial, secMontos],
    sector: [secAlcaldias(true, 'Primero la alcaldía (una o varias); luego, abajo, sus cuadrantes.', '1. Alcaldía'), secTerritorio, secAnios, secEstatus, secDgs, secAlcances, secAdicionales, masTerritorial, secMontos],
    colonia: [secAlcaldias(true, 'Primero la alcaldía (una o varias); luego, abajo, sus colonias.', '1. Alcaldía'), secTerritorio, secAnios, secEstatus, secDgs, secAlcances, secAdicionales, masTerritorial, secMontos],
    obra: [secAlcaldias(false, 'Opcional: muestra sus obras en la lista y en el mapa.', 'Alcaldía'), secElegirObra, ...(obraSel ? [secBufer] : []), secMontos]
  };

  /* ── Paso 2: qué hojas lleva ── */
  const disponibles = hojasDe(tipo);
  const activas = tipo === 'obra' ? [] : hojasActivas(o, delReporte, filtro, Math.max(1, mapas.length));
  const porQue = (h: HojaId): string | null => {
    if (h === 'presentacion' && !o.presentacion.trim()) return 'Escribe la presentación en el paso 4 para que salga.';
    if (h === 'observaciones' && !o.observaciones.trim() && !o.elaboro.trim()) return 'Escribe las observaciones o «Elaboró» en el paso 4 para que salga.';
    if (h === 'programas' && o.hojas.programas && listo && !activas.includes('programas')) return 'Se omite: el reporte trae un solo programa y una sola alcaldía.';
    if (h === 'mapa' && tipo === 'obra' && obraSel && !obraSel.coordenadas) return 'La obra no tiene ubicación: no hay mapa.';
    if (h === 'cercanas' && tipo === 'obra' && !(o.radio > 0)) return 'Sin búfer: no hay obras cercanas (cámbialo en «Análisis de la obra», paso 1).';
    if (h === 'porobra' && listo && !nConDetalle) return 'Las obras del reporte no tienen indicadores ni alcances registrados.';
    return null;
  };
  const orden = ordenarHojas(o.ordenHojas, disponibles);
  // Tarjetas de «Indicadores y alcances por obra»: una por obra con algo registrado; caben unas 3 por hoja.
  const notaPorObra = `Una tarjeta por obra con indicadores o alcances registrados: ${formatoEntero(nConDetalle)} de ${formatoEntero(delReporte.length)} obras, unas ${formatoEntero(Math.max(1, Math.ceil(nConDetalle / 3)))} ${Math.ceil(nConDetalle / 3) === 1 ? 'hoja' : 'hojas'}`;
  const paso2 = (
    <>
      <Seccion titulo="Formato" nota="Elige uno y después ajusta lo que quieras.">
        <div className="cr-formatos" role="radiogroup" aria-label="Formato">
          {formatosDe(tipo).map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={formato === f.id} className="cr-formato-tarjeta" onClick={() => aplicarFormato(f.id)}>
              <b>{f.nombre}</b><small>{f.nota}</small>
            </button>
          ))}
        </div>
        {formato === 'personalizado' && <p className="cr-nota cr-nota-personal">Personalizado: lo ajustaste a mano. Elige un formato para volver a empezar.</p>}
      </Seccion>
      <Plegable titulo="Tamaño y orientación de la hoja" resumen={`${PAPELES.find((x) => x.id === o.papel)?.nombre ?? ''} · ${ORIENTACIONES.find((x) => x.id === o.orientacion)?.nombre.toLowerCase() ?? ''}`}>
      <Seccion titulo="Tipo de hoja" nota="Al imprimir, deja tamaño y márgenes «predeterminados».">
        <div className="cr-papel">
          <label className="cr-campo"><span>Tamaño</span>
            <select value={o.papel} onChange={(e) => cambiar({ papel: e.target.value as Papel })}>
              {PAPELES.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.nota}</option>)}
            </select>
          </label>
        </div>
        <Opciones visible nombre="Orientación" valor={o.orientacion} onCambio={(v: Orientacion) => cambiar({ orientacion: v })} opciones={ORIENTACIONES.map((x) => ({ id: x.id, nombre: x.nombre, nota: x.nota }))} />
      </Seccion>
      </Plegable>
      <Seccion titulo="Hojas" nota="Prende, apaga o mueve con las flechas.">
        <ol className="cr-hojas-lista">
          {orden.map((h, i) => {
            const info = HOJAS.find((x) => x.id === h)!;
            const aviso = porQue(h);
            return (
              <li key={h} data-apagada={!o.hojas[h] || undefined}>
                <Casilla marcada={o.hojas[h]} onCambio={(v) => cambiar({ hojas: { ...o.hojas, [h]: v } })} nota={aviso ?? (h === 'porobra' && listo ? notaPorObra : info.nota)}>{info.nombre}</Casilla>
                {h !== 'portada' && (
                  <span className="cr-mover">
                    <button type="button" className="cr-icono" disabled={i <= 1} onClick={() => cambiar({ ordenHojas: moverHoja(orden, h, -1, disponibles) })} aria-label={`Subir ${info.nombre}`}><ArrowUp size={14} /></button>
                    <button type="button" className="cr-icono" disabled={i === orden.length - 1} onClick={() => cambiar({ ordenHojas: moverHoja(orden, h, 1, disponibles) })} aria-label={`Bajar ${info.nombre}`}><ArrowDown size={14} /></button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {o.ordenHojas.length > 0 && <button type="button" className="cr-link" onClick={() => cambiar({ ordenHojas: [] })}>Volver al orden automático</button>}
        <p className="cr-nota">{o.extras.length ? `Más ${o.extras.length} ${o.extras.length === 1 ? 'hoja extra' : 'hojas extra'} tuyas (se editan en el paso 4).` : 'Para agregar hojas tuyas con texto, imágenes o videos, ve al paso 4.'}</p>
      </Seccion>
      {tipo !== 'obra' && o.hojas.resumen && (
        <Seccion titulo="Gráfica en el resumen">
          <Opciones nombre="Gráfica" valor={o.grafica} onCambio={(v: Grafica) => cambiar({ grafica: v })} opciones={GRAFICAS.map((g) => ({ id: g.id, nombre: g.nombre, nota: g.nota }))} />
        </Seccion>
      )}
      {o.hojas.mapa && (
        <Seccion titulo="Mapa">
          {variasAlcaldias && (
            <Opciones visible nombre="¿Cuántos mapas?" valor={o.mapas} onCambio={(v) => cambiar({ mapas: v })} opciones={[
              { id: 'uno', nombre: 'Uno con todas las alcaldías' }, { id: 'por-alcaldia', nombre: 'Uno por alcaldía' }, { id: 'ambos', nombre: 'Los dos' }
            ]} />
          )}
          {tipo !== 'obra' && (
            <Opciones visible nombre="Encuadre" valor={o.encuadre} onCambio={(v) => cambiar({ encuadre: v })} opciones={[
              { id: 'cerca', nombre: 'De cerca', nota: conTerritorio || !filtro.alcaldias.length ? 'a las obras del reporte' : 'a las alcaldías elegidas' },
              { id: 'obras', nombre: 'Zoom a las obras', nota: 'lo más cerca posible, para verlas bien' },
              { id: 'ciudad', nombre: 'Toda la Ciudad de México', nota: 'con lo elegido resaltado' },
              { id: 'manual', nombre: 'Ajustado a mano', nota: 'tú mueves y acercas cada mapa' }
            ]} />
          )}
          {tipo !== 'obra' && o.encuadre === 'manual' && (
            <div className="cr-ajustes">
              {pedidos.map((p) => (
                <button key={p.llave} type="button" className="ut-btn" onClick={() => setAjustando(p.llave)}>
                  <Move size={14} aria-hidden="true" /> Ajustar {pedidos.length > 1 ? `«${p.titulo}»` : 'el mapa'}
                  <small>{o.encuadresManual[p.llave] ? 'ajustado' : 'sin ajustar: va con zoom a las obras'}</small>
                </button>
              ))}
            </div>
          )}
          {tipo !== 'obra' && (
            <Casilla marcada={o.numerarMapa} onCambio={(v) => cambiar({ numerarMapa: v })}
              nota={!o.hojas.listado || !o.listado.columnas.numero ? 'Prende la hoja «Listado» y su columna «Número» para que se lean juntos' : 'cada obra con el mismo número que lleva en el listado'}>Números en el mapa</Casilla>
          )}
          {tipo === 'obra' && <p className="cr-nota">{o.radio > 0 ? `El mapa se centra en la obra y dibuja el círculo de ${textoRadio(o.radio)} (cámbialo en «Análisis de la obra», paso 1).` : 'Sin búfer: el mapa se acerca a la obra, sin círculo (cámbialo en «Análisis de la obra», paso 1).'}</p>}
          <Opciones visible nombre="Mapa base" valor={o.baseMapa} onCambio={(v: BaseMapa) => cambiar({ baseMapa: v })} opciones={BASES_MAPA.map((b) => ({ id: b.id, nombre: b.nombre, nota: b.nota }))} />
          <Opciones visible nombre="Color de las obras" valor={o.colorMapa} onCambio={(v) => cambiar({ colorMapa: v })} opciones={[{ id: 'programa', nombre: 'Por programa' }, { id: 'estatus', nombre: 'Por estatus' }]} />
        </Seccion>
      )}
      {o.hojas.mapa && (
        <Seccion titulo="Hoja del mapa" nota="Tamaño solo para la hoja del mapa (por ejemplo, para plotter) y lo que lleva encima.">
          <div className="cr-papel">
            <label className="cr-campo"><span>Tamaño de la hoja del mapa</span>
              <select value={o.hojaMapa.papel} onChange={(e) => hojaMapa({ papel: e.target.value as PapelMapa })}>
                {PAPELES_MAPA.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.nota}</option>)}
              </select>
            </label>
            {o.hojaMapa.papel === 'otra' && (
              <div className="cr-medida">
                {(['ancho', 'alto'] as const).map((k) => (
                  <label key={k} className="cr-campo"><span>{k === 'ancho' ? 'Ancho' : 'Alto'} (cm)</span>
                    <input type="number" inputMode="decimal" min={MEDIDA_MAPA.min} max={MEDIDA_MAPA.max} step={1} defaultValue={o.hojaMapa.medida[k]}
                      onChange={(e) => { const v = Number(e.target.value); if (v >= MEDIDA_MAPA.min && v <= MEDIDA_MAPA.max) hojaMapa({ medida: { ...o.hojaMapa.medida, [k]: v } }); }} />
                  </label>
                ))}
              </div>
            )}
          </div>
          {o.hojaMapa.papel !== 'igual' && o.hojaMapa.papel !== 'otra' && (
            <Opciones visible nombre="Orientación de la hoja del mapa" valor={o.hojaMapa.orientacion} onCambio={(v) => hojaMapa({ orientacion: v })} opciones={[{ id: 'horizontal', nombre: 'Horizontal' }, { id: 'vertical', nombre: 'Vertical', nota: 'la leyenda va abajo' }]} />
          )}
          {medidas.propia && <p className="cr-nota">La hoja del mapa sale de {formatoEntero(Math.round(M.w * 2.54))} × {formatoEntero(Math.round(M.h * 2.54))} cm y las demás, del tamaño del reporte. Al imprimir, elige «Guardar como PDF»: ese PDF es el que se manda al plotter. El mapa grande tarda unos segundos más en prepararse.</p>}
          <Opciones visible nombre="Leyenda" valor={o.hojaMapa.leyenda} onCambio={(v) => hojaMapa({ leyenda: v })} opciones={[{ id: 'lado', nombre: 'Al lado del mapa', nota: 'en su columna, como siempre' }, { id: 'encima', nombre: 'Encima del mapa', nota: 'el mapa ocupa toda la hoja' }]} />
          <p className="cr-subtitulo">Elementos de la hoja</p>
          {ELEMENTOS_MAPA.map((e) => e.quitable
            ? <Casilla key={e.id} marcada={!o.hojaMapa.ocultos.includes(e.id)} onCambio={(v) => hojaMapa({ ocultos: v ? o.hojaMapa.ocultos.filter((x) => x !== e.id) : [...o.hojaMapa.ocultos, e.id] })} nota={o.hojaMapa.mover[e.id] ? 'movido de su lugar' : undefined}>{e.nombre}</Casilla>
            : <p key={e.id} className="cr-nota">{e.nombre}: {o.hojaMapa.mover[e.id] ? 'movidos; ' : ''}se pueden mover, pero no quitar (los pide el mapa base).</p>)}
          <div className="cr-ajustes">
            <button type="button" className="ut-btn" aria-pressed={acomodando} onClick={empezarAcomodar}>
              <Move size={14} aria-hidden="true" /> {acomodando ? 'Listo, dejar de mover' : 'Mover elementos en la vista previa'}
              <small>{acomodando ? 'arrastra cada elemento; la «×» lo quita' : 'logo, título, total, simbología, ubicación y créditos'}</small>
            </button>
          </div>
          {Object.keys(o.hojaMapa.mover).length > 0 && <button type="button" className="cr-link" onClick={() => hojaMapa({ mover: {} })}><RotateCcw size={13} aria-hidden="true" /> Regresar todo a su lugar</button>}
        </Seccion>
      )}
    </>
  );

  /* ── Paso 3: listado (o, en la ficha de obra, obras cercanas) ── */
  const agEfectivo = agruparEfectivo(o.listado.agrupar, ctx);
  const nombreAg: Record<Exclude<Agrupar, 'auto'>, string> = { programa: 'por programa', alcaldia: 'por alcaldía', 'alcaldia-programa': 'por alcaldía y programa', dg: 'por Dirección General', 'dg-programa': 'por Dirección General y programa', anio: 'por año', estatus: 'por estatus', ninguno: 'sin agrupar', varios: 'en varios niveles' };
  // Varios niveles (13 nov 2026): el usuario elige 2, 3 o más, uno dentro de otro, y su orden.
  const niveles = o.listado.niveles;
  const nombreNivel = (n: Nivel) => NIVELES.find((x) => x.id === n)!.nombre;
  const moverNivel = (i: number, paso: -1 | 1) => { const l = [...niveles]; [l[i], l[i + paso]] = [l[i + paso], l[i]]; listado({ niveles: l }); };
  const elegirAgrupar = (v: Agrupar) => {
    // Al pasar a «varios» por primera vez, arranca con lo que se ve ahora (o por programa).
    if (v === 'varios' && !niveles.length) { const ahora = nivelesEfectivos(o.listado, ctx); listado({ agrupar: v, niveles: ahora.length ? ahora : ['programa'] }); }
    else listado({ agrupar: v });
  };
  const visibles = columnasEfectivas(o, ctx);
  const escondidas = COLUMNAS.filter((c) => !COLUMNAS_PROYECTO.includes(c.id) && o.listado.columnas[c.id] && !visibles.includes(c.id) && !(c.id === 'monto' && !o.conMontos)).map((c) => c.nombre);
  const conCalle = delReporte.filter((x) => x.ubicacion).length;
  const listado = (x: Partial<OpcionesReporte['listado']>) => cambiar({ listado: { ...o.listado, ...x } });
  // «Proyecto» (SIPRO, 1 dic 2026): fase y avance, juntos o por separado. Desde el 7 dic el estatus «En proyecto» es el de
  // SICOPS y no depende de SIPRO, así que ya no hay interruptor de estatus ni de mapa.
  const nSipro = delReporte.filter((x) => x.sipro).length;
  const proyectoTodo = o.listado.columnas.fase && o.listado.columnas.avanceProyecto;
  const ponerProyecto = (v: boolean) => listado({ columnas: { ...o.listado.columnas, fase: v, avanceProyecto: v } });
  const paso3 = tipo === 'obra' ? (
    <>
      {secBufer}
    </>
  ) : (
    <>
      <Seccion titulo="Agrupar las obras">
        <Opciones nombre="Agrupar" valor={o.listado.agrupar} onCambio={elegirAgrupar} opciones={[
          { id: 'auto', nombre: 'Automático', nota: `ahora: ${nombreAg[agEfectivo]}` },
          { id: 'programa', nombre: 'Por programa' }, { id: 'alcaldia', nombre: 'Por alcaldía' }, { id: 'alcaldia-programa', nombre: 'Por alcaldía y, dentro, por programa' },
          { id: 'dg', nombre: 'Por Dirección General', nota: `${formatoEntero(ctx.dgs.length)} ${ctx.dgs.length === 1 ? 'grupo' : 'grupos'} (DGCOP, ILIFE, DGOT…), de más a menos obras; el resumen agrega «Obras por Dirección General»` },
          { id: 'dg-programa', nombre: 'Por Dirección General y, dentro, por programa', nota: 'cada Dirección General con sus programas; el resumen agrega «Obras por Dirección General»' },
          { id: 'anio', nombre: 'Por año', nota: 'del más antiguo al más reciente; «Sin año registrado» al final; el resumen agrega «Obras por año»' },
          { id: 'estatus', nombre: 'Por estatus' }, { id: 'ninguno', nombre: 'Sin agrupar' },
          { id: 'varios', nombre: 'Varios niveles (tú eliges)', nota: 'un grupo dentro de otro, en el orden que elijas: por ejemplo Dirección General › Año › Programa' }
        ]} />
        {o.listado.agrupar === 'varios' && (
          <div className="cr-niveles">
            <p className="cr-subtitulo">Niveles, de afuera hacia adentro</p>
            {niveles.length ? (
              <ol className="cr-niveles-lista">
                {niveles.map((n, i) => (
                  <li key={n}>
                    <b className="cr-nivel-n">{i + 1}</b><span>{nombreNivel(n)}</span>
                    <span className="cr-mover">
                      <button type="button" className="cr-icono" disabled={i === 0} onClick={() => moverNivel(i, -1)} aria-label={`Subir ${nombreNivel(n)}`}><ArrowUp size={14} /></button>
                      <button type="button" className="cr-icono" disabled={i === niveles.length - 1} onClick={() => moverNivel(i, 1)} aria-label={`Bajar ${nombreNivel(n)}`}><ArrowDown size={14} /></button>
                      <button type="button" className="cr-icono" onClick={() => listado({ niveles: niveles.filter((x) => x !== n) })} aria-label={`Quitar ${nombreNivel(n)}`}><X size={14} /></button>
                    </span>
                  </li>
                ))}
              </ol>
            ) : <p className="cr-nota">Sin niveles: el listado va sin agrupar.</p>}
            {niveles.length < NIVELES.length && (
              <div className="cr-niveles-agregar">
                <span>Agregar nivel:</span>
                {NIVELES.filter((x) => !niveles.includes(x.id)).map((x) => <button key={x.id} type="button" className="cr-chip" onClick={() => listado({ niveles: [...niveles, x.id] })}>+ {x.nombre}</button>)}
              </div>
            )}
            <p className="cr-nota">{niveles.length > 1 ? `Así queda: ${niveles.map(nombreNivel).join(' › ')}. La columna de cada nivel se esconde (ya va en el título del grupo).` : 'Agrega otro nivel para agrupar dentro de cada grupo.'}</p>
          </div>
        )}
      </Seccion>
      {faltan.length > 0 && (
        <Seccion titulo="Obras por definir" nota="Cuentan para la meta de su programa, pero aún no tienen nombre ni ubicación.">
          <Casilla marcada={o.listado.porDefinir} onCambio={(v) => listado({ porDefinir: v })}
            nota={`${faltan.map((x) => `${PROGRAMA.get(x.programa)?.corto ?? x.programa} ${formatoEntero(x.faltan)}`).join(' · ')}: una fila «Por definir» por cada una, al final del listado (también en el Excel).`}>
            Poner las obras por definir al final del listado
          </Casilla>
        </Seccion>
      )}
      <Plegable titulo="Columnas, orden y saltos de hoja" resumen={`${visibles.length + 1} columnas · orden ${o.listado.orden === 'auto' ? 'automático' : o.listado.orden === 'nombre' ? 'por nombre' : o.listado.orden === 'avance' ? 'por avance' : o.listado.orden === 'anio' ? 'por año' : 'por monto'}`}>
      <Seccion titulo="Columnas" nota={escondidas.length ? `Se esconden solas: ${escondidas.join(', ')} (por el agrupado o porque el reporte trae un solo valor).` : 'La columna de la obra siempre va.'}>
        <div className="cr-columnas">
          {COLUMNAS.filter((c) => !COLUMNAS_PROYECTO.includes(c.id)).map((c) => (
            <Casilla key={c.id} marcada={o.listado.columnas[c.id]} deshabilitada={c.soloMonto && !o.conMontos} nota={c.soloMonto && !o.conMontos ? 'Prende «Con montos» en el paso 1' : c.id === 'calle' ? `calle y número como se capturaron en la base; ${formatoEntero(conCalle)} de ${formatoEntero(delReporte.length)} obras la traen` : undefined}
              onCambio={(v) => listado({ columnas: { ...o.listado.columnas, [c.id]: v } as Record<Columna, boolean> })}>{c.nombre}</Casilla>
          ))}
        </div>
        <div className="cr-proyecto">
          <Casilla marcada={proyectoTodo} onCambio={ponerProyecto} nota={`${nSipro ? `Datos de SIPRO: ${formatoEntero(nSipro)} de ${formatoEntero(delReporte.length)} obras de este reporte los traen (UTOPÍAS y Casa de las 3Rs)` : 'Datos de SIPRO (UTOPÍAS y Casa de las 3Rs): este reporte no los trae'}. ${textoFuenteSipro(fuenteSipro())}`}>Proyecto</Casilla>
          <div className="cr-columnas">
            <Casilla marcada={o.listado.columnas.fase} onCambio={(v) => listado({ columnas: { ...o.listado.columnas, fase: v } })}>Fase</Casilla>
            <Casilla marcada={o.listado.columnas.avanceProyecto} onCambio={(v) => listado({ columnas: { ...o.listado.columnas, avanceProyecto: v } })}>Avance</Casilla>
          </div>
        </div>
        <Casilla marcada={o.listado.complemento} onCambio={(v) => listado({ complemento: v })} nota="Escuelas: nivel por CCT · Camina libre: luminarias y km · Comunidad segura: luminarias · Repavimentación: km">Dato complementario bajo el nombre y totales por programa</Casilla>
      </Seccion>
      <Seccion titulo="Orden de las obras">
        <Opciones nombre="Orden" valor={o.listado.orden} onCambio={(v: OrdenObras) => listado({ orden: v })} opciones={[
          { id: 'auto', nombre: 'Automático', nota: 'por estatus (inaugurada → en planeación) y, dentro, de mayor a menor avance' },
          { id: 'nombre', nombre: 'Por nombre (A–Z)' }, { id: 'avance', nombre: 'Por avance (mayor primero)' }, { id: 'anio', nombre: 'Por año (más reciente primero)' },
          { id: 'monto', nombre: 'Por monto (mayor primero)', deshabilitada: !o.conMontos, nota: o.conMontos ? undefined : 'solo con montos' }
        ]} />
      </Seccion>
      <Seccion titulo="¿Cada grupo empieza en hoja nueva?">
        <Opciones nombre="Hoja por grupo" valor={o.listado.hojaPorGrupo} onCambio={(v) => listado({ hojaPorGrupo: v })} opciones={[
          { id: 'auto', nombre: 'Automático', nota: 'sí al agrupar por programa, Dirección General o año, o en dos niveles o más (solo los grupos de afuera); un grupo chico (menos de 8 obras) comparte hoja' },
          { id: 'si', nombre: 'Sí' }, { id: 'no', nombre: 'No' }
        ]} />
      </Seccion>
      </Plegable>
    </>
  );

  /* ── Paso 4: textos y estilo ── */
  const campo = (k: 'titulo' | 'subtitulo' | 'rotulo' | 'lugar' | 'fecha' | 'elaboro' | 'cargo', etiqueta: string, sugerencia: string) => (
    <label className="cr-campo"><span>{etiqueta}</span><input value={o[k]} placeholder={sugerencia} onChange={(e) => cambiar({ [k]: e.target.value } as Partial<OpcionesReporte>)} /></label>
  );
  // Hojas extra: pueden ir después de cualquier hoja que esté prendida.
  const anclasExtra = (tipo === 'obra' ? orden.filter((h) => o.hojas[h]) : activas).map((h) => ({ id: h, nombre: HOJAS.find((x) => x.id === h)!.nombre }));
  const programasNota = [...ctx.programas].sort((x, y) => (PROGRAMA.get(x)?.nombre ?? x).localeCompare(PROGRAMA.get(y)?.nombre ?? y, 'es'));
  const paso4 = (
    <>
      <Seccion titulo="Textos" nota="En blanco va el texto automático (se ve en gris en cada campo).">
        {campo('titulo', 'Título', a.titulo)}
        <label className="cr-campo"><span>Presentación <small>(hoja propia; separa párrafos con una línea en blanco)</small></span><textarea rows={4} value={o.presentacion} onChange={(e) => cambiar({ presentacion: e.target.value })} /></label>
        <label className="cr-campo"><span>Observaciones <small>(hoja de cierre)</small></span><textarea rows={3} value={o.observaciones} onChange={(e) => cambiar({ observaciones: e.target.value })} /></label>
        <div className="cr-dos">{campo('elaboro', 'Elaboró', 'Nombre')}{campo('cargo', 'Cargo', 'Cargo o área')}</div>
        <Plegable titulo="Más textos" resumen="subtítulo, rótulo, lugar y fecha">
          {campo('subtitulo', 'Subtítulo', 'Opcional')}
          {campo('rotulo', 'Rótulo', a.ficha)}
          {campo('lugar', 'Lugar', a.lugar || 'Opcional')}
          {campo('fecha', 'Fecha', fechaHoy())}
        </Plegable>
      </Seccion>
      <Seccion titulo="Comentarios" nota="Aquí llegan los comentarios de SICOPS, por programa y por obra. Léelos, cámbialos si hace falta y marca cuáles salen en la ficha (PDF y Excel). Lo que cambies vale solo para este reporte.">
        <EditorComentarios estado={comEstado} dePrograma={comProg} programas={programasNota} base={comBase} obras={delReporte} valor={o.comentarios} onCambio={(comentarios) => cambiar({ comentarios })} nombre={(x) => o.ediciones[x.id]?.nombre?.trim() || x.titulo} />
      </Seccion>
      <Seccion titulo="Hojas extra" nota="Hojas tuyas con texto, imágenes o videos (del video sale la liga y una imagen de portada). Para conservarlas, usa «Guardar».">
        <EditorHojasExtra extras={o.extras} onCambio={(extras) => cambiar({ extras })} anclas={anclasExtra} />
      </Seccion>
      {tipo !== 'obra' && (
        <Seccion titulo="Notas libres" nota="Texto tuyo debajo del resumen y debajo del nombre de cada programa en el listado. En blanco, no sale nada.">
          <label className="cr-campo"><span>Debajo del resumen</span><textarea rows={3} value={o.notaResumen} onChange={(e) => cambiar({ notaResumen: e.target.value })} /></label>
          <details className="cr-notas-programa" open={Object.values(o.notasPrograma).some((t) => String(t).trim()) || undefined}>
            <summary>Debajo de cada programa <small>({formatoEntero(programasNota.length)})</small></summary>
            {programasNota.map((id) => (
              <label key={id} className="cr-campo"><span>{PROGRAMA.get(id)?.nombre ?? id}</span>
                <textarea rows={2} value={o.notasPrograma[id] ?? ''} onChange={(e) => cambiar({ notasPrograma: { ...o.notasPrograma, [id]: e.target.value } })} />
              </label>
            ))}
          </details>
        </Seccion>
      )}
      <Plegable titulo="Estilo" resumen={`color ${PALETAS.find((x) => x.base === o.color)?.nombre ?? ''} · nombres ${o.caja === 'titulo' ? 'como en el visor' : o.caja === 'base' ? 'como en la base' : 'en mayúsculas'}`}>
      <Seccion titulo="Color" nota="Encabezados, filetes y cifras. Verde, amarillo, rojo y azul quedan para el estatus.">
        <div className="cr-paletas">
          {PALETAS.map((p) => <button key={p.id} type="button" className="cr-paleta" aria-pressed={o.color === p.base} onClick={() => cambiar({ color: p.base })}><i style={{ background: p.base }} aria-hidden="true" />{p.nombre}</button>)}
        </div>
      </Seccion>
      <Seccion titulo="Nombres de las obras">
        <Opciones nombre="Nombres" valor={o.caja} onCambio={(v: Caja) => cambiar({ caja: v })} opciones={[
          { id: 'titulo', nombre: 'Como en el visor', nota: '«Esc. Prim. Benito Juárez»' }, { id: 'base', nombre: 'Como vienen en la base' }, { id: 'mayusculas', nombre: 'En MAYÚSCULAS' }
        ]} />
      </Seccion>
      {tipo !== 'obra' && (
        <Seccion titulo="Orden de programas y alcaldías">
          <Opciones nombre="Programas" valor={o.ordenProgramas} onCambio={(v: OrdenProgramas) => cambiar({ ordenProgramas: v })} opciones={[
            { id: 'indice', nombre: 'Programas: índice del informe', nota: 'por eje, 1.1 a 7' }, { id: 'obras', nombre: 'Programas: de más a menos obras' }, { id: 'alfabetico', nombre: 'Programas: A–Z' }
          ]} />
          <Opciones nombre="Alcaldías" valor={o.ordenAlcaldias} onCambio={(v: OrdenAlcaldias) => cambiar({ ordenAlcaldias: v })} opciones={[
            { id: 'alfabetico', nombre: 'Alcaldías: A–Z' }, { id: 'obras', nombre: 'Alcaldías: de más a menos obras' }
          ]} />
        </Seccion>
      )}
      </Plegable>
    </>
  );

  const pasos = [tipo === 'obra' ? 'Obra' : 'Obras', 'Formato y hojas', tipo === 'obra' ? 'Búfer' : 'Listado', 'Textos y extras'];
  const fraseTexto = falta ?? frase(tipo, delReporte, filtro, o.conMontos, nFaltan, obraSel ? { n: cerca.length, radio: o.radio } : undefined);

  return createPortal(
    <div className="cr" role="dialog" aria-modal="true" aria-label="Crear reporte">
      <aside className="cr-panel">
        {/* Cabecera compacta (10 nov 2026): título, pasos y una frase con lo que se va a generar; lo demás vive en los pasos. */}
        <header className="cr-cab">
          <h2>Crear reporte</h2>
          <button type="button" className="ut-cerrar" onClick={onCerrar} aria-label="Cerrar el creador de reportes"><X size={20} /></button>
        </header>
        <nav className="cr-pasos" aria-label="Pasos">
          {pasos.map((p, i) => <button key={p} type="button" aria-current={paso === i ? 'step' : undefined} data-hecho={i < paso || undefined} onClick={() => irA(i)}><b>{i + 1}</b><span>{p}</span></button>)}
        </nav>
        <p className="cr-frase" aria-live="polite" data-falta={!!falta || undefined}>
          {fraseTexto}
          {paso !== 1 && <> · <button type="button" className="cr-link cr-frase-formato" onClick={() => irA(1)}>{formato === 'personalizado' ? 'Formato personalizado' : FORMATOS.find((f) => f.id === formato)?.nombre}</button></>}
        </p>
        <div className="cr-contenido" ref={contenido}>
          {paso === 0 && (
            <>
              <Seccion titulo="¿De qué es el reporte?">
                <div className="cr-tipos" role="radiogroup" aria-label="Tipo de ficha">
                  {TIPOS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => cambiarTipo(t.id)} title={t.nota}>{t.nombre}</button>)}
                </div>
                <p className="cr-tipo-nota">{TIPOS.find((t) => t.id === tipo)!.nota}</p>
              </Seccion>
              {paso1[tipo]}
            </>
          )}
          {paso === 1 && paso2}
          {paso === 2 && paso3}
          {paso === 3 && paso4}
          {/* Anterior / siguiente al final de cada paso: el recorrido se entiende sin adivinar las pestañas. */}
          <div className="cr-navegar">
            {paso > 0 ? <button type="button" className="cr-link" onClick={() => irA(paso - 1)}><ArrowLeft size={14} aria-hidden="true" /> {pasos[paso - 1]}</button> : <span />}
            {paso < pasos.length - 1
              ? <button type="button" className="ut-btn cr-siguiente" onClick={() => irA(paso + 1)} disabled={paso === 0 && !!falta}>Siguiente: {pasos[paso + 1]} <ArrowRight size={15} aria-hidden="true" /></button>
              : <p className="cr-nota cr-ultimo">Revisa la vista previa y usa «Imprimir o guardar PDF».</p>}
          </div>
        </div>
        <footer className="cr-pie">
          <span className="cr-pie-izq">
            <button type="button" className="cr-link" onClick={deCero}><RotateCcw size={13} aria-hidden="true" /> Empezar de cero</button>
            <button type="button" className="cr-link" onClick={guardarReporte} disabled={!listo} title="Guarda este reporte (filtros, hojas, textos e imágenes) en un archivo para retomarlo después"><Save size={13} aria-hidden="true" /> Guardar</button>
            <button type="button" className="cr-link" onClick={bajarJson} disabled={!listo} title="Descarga las obras del reporte en una tabla JSON, solo con los datos elegidos en las opciones (columnas, montos, estatus…)"><Braces size={13} aria-hidden="true" /> JSON</button>
            <button type="button" className="cr-link" onClick={bajarGeojson} disabled={!listo} title="Descarga las obras del reporte con su ubicación (GeoJSON), solo con los datos elegidos en las opciones"><MapPinned size={13} aria-hidden="true" /> GeoJSON</button>
            <label className="cr-link cr-abrir" title="Abre un reporte guardado; se arma con los datos de hoy"><FolderOpen size={13} aria-hidden="true" /> Abrir
              <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void abrirReporte(f); }} />
            </label>
          </span>
          <span className="cr-pie-acciones">
            <button type="button" className="ut-btn" onClick={excel} disabled={!listo}><FileSpreadsheet size={16} aria-hidden="true" /> Excel</button>
            <button type="button" className="ut-btn ut-btn-solido" onClick={imprimir} disabled={!listo || mapasPendientes}>
              <Printer size={16} aria-hidden="true" /> {mapasPendientes && listo ? 'Preparando mapa…' : 'Imprimir o guardar PDF'}
            </button>
          </span>
          {avisoArchivo && <p className="cr-nota cr-aviso-archivo">{avisoArchivo}</p>}
        </footer>
      </aside>
      <main className="cr-previa" ref={previa} aria-label="Vista previa del reporte">
        <p className="cr-aviso-previa">{acomodando
          ? <><Move size={15} aria-hidden="true" /> Arrastra el logo, el título, el total, la simbología, la ubicación o los créditos a donde quieras. La «×» quita uno; lo recuperas en «Hoja del mapa» (paso 2).</>
          : <><MousePointerClick size={15} aria-hidden="true" /> Vista previa del reporte: haz clic en una hoja para ir a donde se edita. Los saltos de hoja exactos se ven al imprimir.</>}</p>
        {listo && revision && tipo !== 'obra' && <ListaRevision obras={delReporte} />}
        {listo ? (
          <div className="cr-hojas" data-acomodando={acomodando || undefined} style={{ zoom, '--ut-morado': vista.o.color } as React.CSSProperties} onClick={(e) => {
            // Clic en una hoja → el paso donde se edita (las ligas del PDF siguen funcionando). Moviendo elementos, no.
            const t = e.target as HTMLElement;
            if (t.closest('a') || (acomodando && t.closest('.rp-hoja-h'))) return;
            const h = t.closest<HTMLElement>('[data-editar]');
            if (h) irA(Number(h.dataset.editar));
          }}>
            <style>{cssHoja}</style>
            {vista.tipo === 'obra'
              ? vista.obras[0] && <FichaObra obra={vista.obras[0]} todas={obras} filtro={vista.filtro} o={vista.o} mapa={vista.mapas[0] ?? null} acomodar={acomodar} />
              : <FichaCompleta tipo={vista.tipo} obras={vista.obras} filtro={vista.filtro} o={vista.o} mapas={vista.mapas} faltan={vista.faltan} geometrias={geometrias} acomodar={acomodar} />}
          </div>
        ) : (
          <p className="cr-vacio">{falta ?? 'Ninguna obra cumple los filtros. Quita alguno en el paso 1.'}</p>
        )}
      </main>
      {pedidoAjuste && (
        <AjustarEncuadre pedido={{ ...pedidoAjuste.pedido, encuadre: 'manual' }} titulo={pedidoAjuste.titulo} ajustado={!!o.encuadresManual[pedidoAjuste.llave]}
          onCerrar={() => setAjustando(null)}
          onUsar={(b: Limites | null) => {
            const resto = Object.fromEntries(Object.entries(o.encuadresManual).filter(([k]) => k !== pedidoAjuste.llave));
            cambiar({ encuadresManual: b ? { ...resto, [pedidoAjuste.llave]: b } : resto });
            setAjustando(null);
          }} />
      )}
    </div>,
    document.body
  );
};
