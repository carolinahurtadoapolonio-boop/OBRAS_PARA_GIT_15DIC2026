// «Ajustado a mano» (10 nov 2026): ventana con el mismo mapa del reporte, que el usuario mueve y acerca; al
// «Usar este encuadre», el mapa impreso sale exactamente con lo que se ve (mismo ancho y alto proporcionales).

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import { Check, RotateCcw, X } from 'lucide-react';
import { prepararWorker } from '../../tarjetero/mapaWorker';
import { instalarPines } from '../iconos';
import { encuadre, estilo, paddingDe, type PedidoMapa } from './mapaReporte';
import type { Limites } from './opciones';

const ANCHO = 900, ALTO = 640;

export const AjustarEncuadre: React.FC<{ pedido: PedidoMapa; titulo: string; ajustado: boolean; onUsar: (b: Limites | null) => void; onCerrar: () => void }> = ({ pedido, titulo, ajustado, onUsar, onCerrar }) => {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const [tam, setTam] = useState({ w: 0, h: 0 });

  // Recuadro con la proporción del mapa de la hoja, lo más grande que quepa en la ventana.
  useEffect(() => {
    const medir = () => {
      const w0 = pedido.ancho ?? ANCHO, h0 = pedido.alto ?? ALTO;
      const k = Math.min((window.innerWidth * 0.9) / w0, (window.innerHeight * 0.68) / h0);
      setTam({ w: Math.round(w0 * k), h: Math.round(h0 * k) });
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [pedido.ancho, pedido.alto]);

  useEffect(() => {
    if (!tam.w || !caja.current) return;
    let vivo = true;
    let m: maplibregl.Map | null = null;
    prepararWorker().then(() => {
      if (!vivo || !caja.current) return;
      m = new maplibregl.Map({
        container: caja.current, style: estilo(pedido), bounds: encuadre(pedido), fitBoundsOptions: { padding: paddingDe(pedido) },
        attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 17
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      instalarPines(m);
      mapa.current = m;
    });
    return () => { vivo = false; m?.remove(); mapa.current = null; };
    // El mapa se arma una vez por ventana abierta (o si cambia el tamaño del recuadro).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tam.w, tam.h]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onCerrar]);

  const usar = () => {
    const b = mapa.current?.getBounds();
    if (b) onUsar([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]);
  };

  return createPortal(
    <div className="cr-ajustar-fondo" role="dialog" aria-modal="true" aria-label={`Ajustar el mapa: ${titulo}`} onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="cr-ajustar">
        <header>
          <div><b>Ajustar el mapa</b><small>{titulo} · arrastra para mover; rueda del mouse o botones + / − para acercar. Sale tal cual se ve aquí.</small></div>
          <button type="button" className="cr-icono" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
        </header>
        <div ref={caja} className="cr-ajustar-mapa" style={{ width: tam.w, height: tam.h }} />
        <footer>
          {ajustado && <button type="button" className="cr-link" onClick={() => onUsar(null)}><RotateCcw size={13} aria-hidden="true" /> Volver al zoom a las obras</button>}
          <span className="cr-pie-acciones">
            <button type="button" className="ut-btn" onClick={onCerrar}>Cancelar</button>
            <button type="button" className="ut-btn ut-btn-solido" onClick={usar}><Check size={16} aria-hidden="true" /> Usar este encuadre</button>
          </span>
        </footer>
      </div>
    </div>,
    document.body
  );
};
