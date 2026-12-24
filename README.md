# Visor de Obras · SOBSE

Código del visor de obras públicas de la Secretaría de Obras y Servicios (SIG SOBSE + SICOPS), del API que lo alimenta y de los procesos que corren en el servidor.

> **Repositorio privado.** No hay contraseñas en el código, pero sí nombres de bases, rutas del servidor y reglas internas. No lo hagas público.

## Qué hay en cada carpeta

| Carpeta | Qué es |
|---|---|
| `visor/` | El visor web (React + Vite + MapLibre), publicado en `/OBRAS/` y `/OBRAS/admin/`. El código está en `src/obras/`. |
| `visor/server/` | API de obras (Express). Lee la base `reportes_ps` en **solo lectura**. En el servidor corre con PM2 como `obras-api`, puerto 3051. |
| `visor/public/capas/` | Capas del mapa (GeoJSON y PMTiles). Son necesarias para compilar. |
| `servicios-servidor/` | Procesos que corren en el servidor junto al sincronizador: estatus de SICOPS, avance de SIPRO y comentarios. Todos son de solo lectura. |
| `app-movil/` | Prototipo de la app móvil (solo para ver las obras) y su servidor de pruebas. |

La guía completa del visor está en [visor/LEEME_OBRAS.md](visor/LEEME_OBRAS.md).

## Arrancar en local

Requisitos: Node 20 o más reciente, y acceso de solo lectura a `reportes_ps`.

1. Copia `visor/server/.env.example` como `visor/server/.env` y llena los datos de conexión. Las credenciales las da el responsable del sistema, nunca por el repositorio.
2. Copia `visor/.env.production.example` como `visor/.env.production` con la URL del API publicado.
3. Instala y arranca:

```
cd visor
npm ci
npm run api
npm run dev
```

El visor abre en `http://127.0.0.1:3050/OBRAS/`. Las pruebas se corren con `npm run obras:test` y necesitan el API corriendo.

## Reglas

- **Nunca subas un `.env`.** El `.gitignore` ya los excluye; revisa con `git status` antes de cada commit.
- **Las bases se usan solo para leer.** Cualquier corrección en SICOPS o SIG SOBSE se hace con autorización, con respaldo previo y con un script que se pueda revertir.
- **Al servidor solo se sube lo compilado** (`dist/`), y antes se respalda lo que hay.

## Lo que no está en este repositorio

- **Credenciales y archivos `.env`.**
- **El sincronizador `reportes-ps-sync`.** La versión vigente es la del servidor (`/opt/reportes-ps-sync/sincronizar.js`) y las copias locales están viejas. Para versionarlo hay que bajar primero la del servidor.
- **Respaldos de la base, análisis, scripts de corrección y archivos de trabajo.**
