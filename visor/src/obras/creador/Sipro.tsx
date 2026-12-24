// Proyecto (SIPRO) en el reporte (30 nov 2026): su fase y su avance, aparte del estatus y el avance de la obra.
import React from 'react';
import { ETAPA, textoAvance, type Obra } from '../modelo';

const COLOR = ETAPA.get('proyecto')!.color;
const barra = (a: number, color: string) => <span className="rp-barra-av"><span style={{ width: `${Math.min(100, Math.max(0, a))}%`, background: color }} /></span>;

export const FaseProyecto: React.FC<{ o: Obra }> = ({ o }) => (o.sipro ? <span className="rp-estatus cr-fase" style={{ '--e': COLOR } as React.CSSProperties}>{o.sipro.fase}</span> : <>—</>);
export const AvanceProyecto: React.FC<{ o: Obra }> = ({ o }) => (!o.sipro ? <>—</> : o.sipro.avance == null ? <small>Sin dato</small> : <>{barra(o.sipro.avance, COLOR)}<b>{textoAvance(o.sipro.avance)}</b></>);
/** Avance físico de la obra. */
export const AvanceObra: React.FC<{ o: Obra }> = ({ o }) => (o.avance == null ? <small>Sin dato</small> : <>{barra(o.avance, (o.etapa && ETAPA.get(o.etapa)?.color) ?? 'var(--ut-morado)')}<b>{textoAvance(o.avance)}</b></>);
