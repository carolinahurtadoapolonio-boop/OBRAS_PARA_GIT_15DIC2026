import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const MAPLIBRE_ASSET_FILES = [
  'maplibre-gl-worker.js',
  'maplibre-gl-shared.js'
];

// Visor de obras terminadas: se publica en su propia carpeta (/OBRAS/).
const BASE_PATH = '/OBRAS/';
// Versioned folder: the worker and its sibling shared chunk have no content
// hash, so a cached copy from another maplibre-gl version must never be
// paired with the current main bundle.
const MAPLIBRE_VERSION = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'node_modules/maplibre-gl/package.json'), 'utf-8')
).version;
const MAPLIBRE_ASSET_DIR = `maplibre-assets/${MAPLIBRE_VERSION}/`;
const MAPLIBRE_ASSET_PREFIX = `${BASE_PATH}${MAPLIBRE_ASSET_DIR}`;

function maplibreWorkerAssets(): Plugin {
  const srcDir = path.resolve(
    __dirname,
    'node_modules/maplibre-gl/dist'
  );

  // Publish .js modules: some shared hosts serve .mjs as text/plain.
  // Rewrite the worker's relative import as well as its public filename.
  function assetSource(fileName: string) {
    return fs.readFileSync(
      path.join(srcDir, fileName.replace(/\.js$/, '.mjs')), 'utf-8'
    ).replaceAll('./maplibre-gl-shared.mjs', './maplibre-gl-shared.js');
  }

  return {
    name: 'maplibre-worker-assets',

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(MAPLIBRE_ASSET_PREFIX)) {
          return next();
        }

        const fileName = req.url
          .slice(MAPLIBRE_ASSET_PREFIX.length)
          .split('?')[0];

        if (!MAPLIBRE_ASSET_FILES.includes(fileName)) {
          return next();
        }

        res.setHeader('Content-Type', 'text/javascript');

        res.end(assetSource(fileName));
      });
    },

    generateBundle() {
      for (const fileName of MAPLIBRE_ASSET_FILES) {
        this.emitFile({
          type: 'asset',
          fileName: `${MAPLIBRE_ASSET_DIR}${fileName}`,
          source: assetSource(fileName)
        });
      }
    }
  };
}

// /OBRAS/admin/ (vista de administrador, 11 nov 2026): la misma página en su carpeta; main.tsx ve la ruta y pide
// iniciar sesión antes de mostrar el creador de reportes. Sin reglas de .htaccess: es un archivo más.
function paginaAdmin(): Plugin {
  let salida = '';
  return {
    name: 'pagina-admin',
    apply: 'build',
    configResolved(c) { salida = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const html = fs.readFileSync(path.join(salida, 'index.html'), 'utf-8').replace('<title>Obras · SOBSE</title>', '<title>Administración · Obras · SOBSE</title>');
      fs.mkdirSync(path.join(salida, 'admin'), { recursive: true });
      fs.writeFileSync(path.join(salida, 'admin', 'index.html'), html);
    }
  };
}

export default defineConfig(() => {
  return {
    base: BASE_PATH,

    define: {
      __MAPLIBRE_ASSET_DIR__: JSON.stringify(MAPLIBRE_ASSET_DIR),
      __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
    },

    plugins: [
      react(),
      tailwindcss(),
      maplibreWorkerAssets(),
      paginaAdmin()
    ],

    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },

    // Una página: el visor de obras (src/obras).
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
        },
      },
    },

    server: {
      // El API de obras (npm run api) en desarrollo: /OBRAS/api/obras → http://127.0.0.1:3051/api/obras
      proxy: {
        [`${BASE_PATH}api`]: { target: 'http://127.0.0.1:3051', rewrite: (p: string) => p.slice(BASE_PATH.length - 1) }
      },
      hmr: process.env.DISABLE_HMR !== 'true',

      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              // Documentation and source archives are not part of the app; a
              // file locked there (e.g. a .zip being written) must not take
              // the dev server down.
              ignored: ['**/docs/**', '**/_contexto/**', '**/Archivos de relleno/**', '**/Archivos/**', '**/.backup-*/**'],
            },
    },
  };
});