import * as maplibregl from 'maplibre-gl';

const WORKER_DIR = `${import.meta.env.BASE_URL}${__MAPLIBRE_ASSET_DIR__}`;
let workerListo: Promise<void> | null = null;

/**
 * Starts MapLibre's worker from local blob: URLs built with plain fetch()es.
 * A module worker's own script request is not reliably answered by the
 * service worker when the device is offline; ordinary fetches are. With the
 * two files in the SW cache, the tarjetero's maps therefore work without
 * connection. Falls back to the plain URL if anything here fails. Shared by
 * Territorio and the alcaldía summary map: prepared once.
 */
export function prepararWorker(): Promise<void> {
  if (workerListo) return workerListo;
  workerListo = (async () => {
    try {
      const res = await Promise.all([fetch(`${WORKER_DIR}maplibre-gl-worker.js`), fetch(`${WORKER_DIR}maplibre-gl-shared.js`)]);
      if (res.some((r) => !r.ok)) throw new Error('worker no disponible');
      const [worker, shared] = await Promise.all(res.map((r) => r.text()));
      const sharedUrl = URL.createObjectURL(new Blob([shared], { type: 'text/javascript' }));
      const fuente = worker.replace('"./maplibre-gl-shared.js"', JSON.stringify(sharedUrl));
      if (fuente === worker) throw new Error('import del worker no reconocido');
      maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([fuente], { type: 'text/javascript' })));
    } catch {
      maplibregl.setWorkerUrl(`${WORKER_DIR}maplibre-gl-worker.js`);
    }
  })();
  return workerListo;
}
