# Obras 2024–2026 (todas) · Explorador territorial

Copia del visor de **Obras terminadas** (`../visor/`) que muestra **todas las obras de SIG SOBSE y SICOPS**
(terminadas, inauguradas, en proceso y sin iniciar) con su avance físico. Las obras se leen **en vivo** de
`reportes_ps` mediante un API propio (`server/`); ya no hay archivo exportado.

- Ruta pública: `/OBRAS/` (para cambiarla: `vite.config.ts`, `index.html`, `public/.htaccess` y el e2e si se publica en otra).
- Código del visor en `src/obras/`; misma base visual que UTOPÍAS. API en `server/`.

## 1. Arrancar

Necesita `server/.env` (credenciales de **solo lectura** de `reportes_ps`; ver `server/.env.example`; no se versiona).

```
npm ci
npm run api
npm run dev
```

`npm run api` levanta el API en `http://127.0.0.1:3051/api/obras`; `npm run dev` abre el visor en `http://127.0.0.1:3050/OBRAS/` y le pasa `/OBRAS/api/…` al API.

| Comando | Para qué |
|---|---|
| `npm run api` | API de obras en desarrollo (puerto 3051) |
| `npm run api:build` | API en un solo archivo, `server/dist/obras-api.mjs` (+ archivos de apoyo), para PM2 |
| `npm run obras:test` | Pruebas del modelo y de los datos **en vivo** (con el API corriendo; otra URL: `OBRAS_API=…`) |
| `npm run obras:e2e` | Recorrido en navegador (con `npm run api` y `npm run dev` corriendo) |
| `npm run build` | Compila el visor a `dist/` (toma la URL del API de `.env.production`) |

## 2. Qué muestra

- **Ciudad:** total de obras y alcaldías; filtros por **etapa**, **año** y **programa** (agrupados por eje, con buscador); carrusel de alcaldías con sus obras por eje. Al pie, la hora de la última actualización de `reportes_ps`.
- **Alcaldía:** obras por eje y programa, y cuántas hay de cada etapa.
- **Obra:** programa, año, estatus, **avance físico** (barra, % y fuente), **información general** (indicadores: monto, población beneficiada, superficies, alumnos, locatarios…), **alcances de obra** (concepto, acción, cantidad y unidad; los primeros 6 y «Ver todos»), ubicación, eje y apartado, fuente y clave; fotos de SICOPS si las hay. Si la obra está en las dos fuentes, la ficha dice el avance que registra la otra.

## 3. Datos: `reportes_ps` en vivo (`server/`)

`reportes_ps` (Postgres, mismo servidor) unifica `sig_sobse` y `ps_sicops_final`; el servicio `reportes-ps-sync` (PM2) la reconstruye **cada 3 minutos**. El API la lee con la cuenta `reportes_ps_lectura` y, además, con cada transacción forzada a solo lectura. **Nunca se escribe en ella.**

- **Una fila por obra**: el cruce entre las dos fuentes ya viene hecho (`correspondencia`); el API no deduplica. Sin bajas (`fecha_baja`) ni CANCELADAS.
- **Avance**: `avance_pct` tal cual viene (ya resuelto de la fuente correcta; **no se recalcula**). Única regla del visor encima: **obra terminada o inaugurada = 100 %**; el valor de `reportes_ps` queda en `avanceBase` y la ficha lo dice.
- **id estable**: `clave_unica` (si dos filas la comparten, se le agrega `~sicops-<id>` o `~sig-<tabla>-<id>`). `obras.id` de `reportes_ps` cambia en cada refresco y **no se usa**.
- **Programa**: `programa_texto`; si viene vacío (obras que solo están en SICOPS), el nombre del catálogo de SICOPS por `programa_id_sicops` (`server/programas_sicops.json`, copia de `catalogo_programas` del 5 nov 2026).
- **Fotos**: la tabla `fotos` trae rutas del backend de SICOPS (`/uploads/evidencia/…`, verificado): se les antepone `https://srv1574556.hstgr.cloud/ps-sicops`. Hasta 24 por obra.
- **Información general** (`informacion_general`): por obra, cada indicador con su valor o texto. Un **0** es un campo sin capturar (casi mil montos vienen en 0) y no se muestra. Si el mismo indicador viene de las dos fuentes, queda el más reciente.
- **Alcances** (`alcances`): concepto, acción, cantidad y unidad, tal cual; «SIN CLASIFICAR» no se muestra (EJECUTADO / PROYECTADO sí). En pantalla solo se ajusta la presentación (acentos, mayúsculas, plurales de la unidad: «PIEZA (S)» → «piezas»).
- **Sin geometría**: punto de su liga de Google Maps (caché `server/google_maps.json`; las ligas cortas nuevas se resuelven solas).
- **Caché del API**: relee `reportes_ps` como mucho cada 60 s (`CACHE_SEGUNDOS`); responde con gzip y ETag (304 si no cambió). Si la base no responde, sirve la última copia buena.

Rutas (bajo `API_BASE`, por omisión `/api`; en producción `/obras-api`):

| Ruta | Qué devuelve |
|---|---|
| `GET …/obras` | FeatureCollection completa (+ `programas`, `sincronizado`). Filtros opcionales, listas con coma: `etapa`, `anio`, `programa`, `alcaldia`, `eje` (1–5 u `otras`), `fuente` (`sicops`/`sig_sobse`), `con_fotos=1`, `q` (texto en el nombre) |
| `GET …/obras/:id` | Una obra (id = clave_unica) |
| `GET …/salud` | Obras y hora de la última sincronización |

Pendientes en `reportes_ps` (se ven en el visor; corregir allá, no aquí):
- Obras que solo están en SICOPS: `programa_texto` vacío (se suple con el catálogo).
- `avance_actualizado_en` vacío en todas: la ficha no puede dar fecha de avance.
- Algunas UTOPÍAS de SIG SOBSE traen `avance_pct` como fracción (Parque Japón 0.56, Deportivo El Triángulo 0.71, Centro SCOP 0.02); las terminadas o inauguradas se cubren con la regla del 100 %.
- Dos obras con la misma clave_unica que reportes_ps no cruzó (no están en `correspondencia`): Centro Integral de Bienestar y Convivencia Animal Xolotl (SIG punto 4012 / SICOPS 950) y Hospital de Policías (SIG punto 3208 / SICOPS 663). **El API las une** (`unificarPorClave` en `server/obras.mts`): registro solo-SIG + registro solo-SICOPS con la misma clave y alcaldía = una obra; manda SICOPS (nombre, programa, estatus, avance) y SIG SOBSE completa lo que falte. Hospital de Policías: SICOPS 7 % en proceso vs SIG SOBSE 88.35 %.
- Puentes peatonales (32) y vehiculares (24) que solo están en SICOPS: sin monto en reportes_ps; se muestran sin monto (decisión del 6 nov 2026). El importe de su contrato cubre varias obras y no se reparte.
- El mercado La Paz (`PLATSOBSE_DGOIV_MANTENIMIENTO_MERCADOS_PUBLICOS_PAZ`) viene con `programa_texto` REPAVIMENTACION.

Monto: el indicador MONTO DE INVERSION de `informacion_general`; si no viene (Cablebús, Trolebús, Tren Ligero, Metrobús…), el de la obra (`obras.monto`). «Mantenimiento a UTOPÍAS» es programa aparte de «Construcción de UTOPÍAS» (56 obras).

**Yólotl Anáhuac por Unidad Territorial (6 nov 2026):** los 8 polígonos (pueblos) de `sig_sobse` se muestran como las **17 UT** del IECM que los forman (`server/yolotl_ut.geojson`: «Colonias del IECM 2022» de datos.cdmx.gob.mx, recortadas a cada polígono; cuentan las UT con al menos 4 ha dentro, por eso quedan fuera Rosendo Salazar y Ayocatitla). Cada UT hereda estatus, avance, monto y alcances **del polígono completo** (la ficha lo dice). id: `<clave del polígono>~UT-<CVEUT>`; un enlace viejo al polígono abre su primera UT. Para recalcular con otro marco del IECM: script de cruce en PostGIS (solo lectura) con la capa nueva.

Eje 3: Agencia del Empleo, Aldea Juvenil y Central de Abastos (Demolición) («Obras adicionales» de SIG SOBSE) van como «Obras adicionales: empleo y abasto» (`PROGRAMA_POR_CLAVE` en `server/obras.mts`). Skate park: eje 4. Leyenda «sin frente definido»: obras que se cuentan pero no tienen ubicación para verse en el mapa.

**Correcciones aplicadas en las bases madre** (scripts con respaldo y opción `--revertir` en `../ANALISIS/correcciones/`):
- 6 nov 2026 · `ps_sicops_final.obras`: las 16 plazas del Centro Histórico pasaron del programa 81 («14 plazas del Centro Histórico») al 26 «Parques Alegría». Parques Alegría queda en 37 (1 de 2024, 20 de 2025, 16 de 2026). Sus 8 contratos siguen con programa 66 (Yólotl Anáhuac en el catálogo): sin tocar.

**Ejes 6 y 7 y «Otras obras» (6 nov 2026):** eje 6 «Grandes obras que transforman la ciudad» (Jardín Flotante Tlallipan, Universidad de las Artes, Instalaciones administrativas de la SSC, Hospital de Policías) y eje 7 «Servicios que transforman la ciudad» (Repavimentación). Eje 2 incluye además Metrobús, carril confinado del Metrobús y pasos a desnivel; Obras adicionales se quedan en Otras. Lo que no está en ningún eje va en «Otras obras», **oculto al inicio** (mapa, conteos y carrusel); el encabezado «Otras obras» lo muestra u oculta (`Filtro.otras`). Elegir un programa de Otras obras también lo muestra.

**Ronda 4 (6 nov 2026):** «Otras obras» se llama **«Otras acciones»**: ocultas al inicio y **nunca se suman al marcador** (aunque se muestren, se avisa «+ N otras acciones (no se suman)»). Mantenimiento a UTOPÍAS va en Otras acciones. Carril confinado del Metrobús: eje 7. Eje 3: Agencia del Empleo, Aldea Juvenil y Central de Abastos, cada una su propio programa. **Metas por programa** (`METAS` en `src/obras/modelo.ts`): Parques Alegría 52; lo que falta para la meta se muestra «por definir» en la leyenda «sin frente definido» y se suma al marcador y al programa (no tiene año ni estatus: no cuenta con filtro de año o estatus).

**Ronda 5 (6 nov 2026, 12:45 h):** Mercados 269: el Mercado CETRAM Huipulco (2025, SIG «Mercados públicos») cuenta en Mercados (`PROGRAMA_POR_CLAVE`). Pasos a desnivel: eje 3 (en «otros»). Puentes vehiculares 133 (33 en 2026): los 8 frentes de SICOPS sin ubicación (5 cuadrantes por emergencia, Av. Pacífico, Calle Santiago, Trébol Constitución) se dejan fuera del visor con `FUERA_DEL_VISOR` en `server/obras.mts` (las bases no se tocan). `METAS` ahora lleva año: Puentes peatonales 130 (34 sin referencia geográfica en 2026, para 66 en ese año) y Parques Alegría 52 (15 sin referencia en 2026). Lo sin referencia cuenta con el filtro de año 2026, no con filtro de estatus.

**Direcciones Generales (8 nov 2026):** el API entrega `dg` por obra: el texto de SIG SOBSE (`dg_texto`) y, si falta, el catálogo de SICOPS (`catalogo_dgs`: 1 DGCOP, 2 DGOT, 3 DGPEST, 4 DGSUS, 5 DGOIV, 6 ILIFE). Si las dos bases difieren (6 obras), manda SIG. En el visor (`DesgloseDg` en `Panel.tsx`, `DGS`/`porDg` en `modelo.ts`): desglose por Dirección en la cabecera de la alcaldía y dentro de cada programa (barra segmentada + chips que filtran la lista), sigla en cada obra y nombre completo en la ficha. Publicar el API antes que el visor.

**Ficha territorial por alcaldía (8 nov 2026):** botón «Reporte de la alcaldía» en la vista de alcaldía (`Reporte.tsx` + `reporte.css`). Misma organización que el ejemplo `ARCHIVOS DE TRABAJO /Ejemplo de organizacion de informacion/ficha-territorial-2026-11-08.pdf`, con la identidad del visor: 1) resumen (estatus, obras, programas, colonias, Direcciones Generales y obras por programa agrupadas por eje; «Otras acciones» aparte, no se suman); 2) mapa de la alcaldía en hoja horizontal (captura del propio mapa con `capturador` de `Mapa.tsx`) con leyenda por puntos/líneas/polígonos y ubicación en la Ciudad; 3) anexo por programa (totales, Direcciones, alcances principales sumados por acción·concepto·unidad, tabla de obras con DG, año, estatus, avance y colonia). Respeta los filtros del visor y se guarda como PDF con «Imprimir». Ejemplo generado: `ficha-territorial-AZCAPOTZALCO-visor-nuevo.pdf` en esa misma carpeta.

**Reporte ejecutivo v4 (8 nov 2026):** filtro de estatus de selección múltiple (`Filtro.etapas: Etapa[]`; `normalizarFiltro` convierte el filtro guardado con la forma anterior). Dos reportes (`Reporte.tsx`, `AlcanceReporte`): por alcaldía (botón «Reporte» en la alcaldía) y por programa (botón «Reporte» en la tarjeta de la Ciudad cuando hay programas elegidos; mapa de toda la Ciudad). Orden ejecutivo: 1) resumen (estatus elegidos; con uno solo no se desglosa), totales, Direcciones Generales, tabla por programa (alcaldía) o por alcaldía (programa) y el listado de obras (por programa o agrupado por alcaldía); 2) mapa; 3) anexo con información general sumada (sin población por radio) y alcances agrupados por acción. Sin colonias por ahora (dato en revisión).

**Reporte v7 (8 nov 2026):** formato de hojas: hoja 1 = resumen y obras por programa (tarjetas por eje en una columna, en orden; un renglón por programa con cifra y estatus en texto) o resumen por alcaldía (mosaicos); desde la hoja 2 el listado de obras; luego el mapa y al final el anexo. Pie de página con título y «Página X de N» (`@page` con cajas de margen; requiere Chrome reciente). Sin textos de apoyo («con los filtros del visor», fuentes del mapa, «suma de lo capturado»).

**Reporte final de la tanda (8 nov 2026):** hoja 1 con encabezado ligero (Secretaría, «Ficha territorial», nivel y fecha) y **bloque de identificación** (nivel de análisis, nombre, obras y programas —o alcaldías en el reporte por programa—), más el contexto de filtros redactado solo; resumen sin repetir totales; estatus en texto de color; reparto por DG por programa (partición, sin doble conteo). Listado: columnas # · obra · colonia · DG · año · estatus · avance, con dato complementario bajo el nombre (escuelas: nivel por CCT o nombre; camina: luminarias instaladas —suma de alcances de INSTALACIÓN en unidades de luminaria— y longitud del indicador; comunidad: luminarias; repavimentación: `longitudKm` = SIG «long (km)», nuevo en el API). Sin cifras repetidas entre secciones. Anexo de información general y alcances desactivado (`MOSTRAR_ANEXO = false` en `Reporte.tsx`).

Programas: los 13 del listado de terminadas conservan nombre corto y color (`CONOCIDOS` en `src/obras/modelo.ts`); los demás se arman en el API con el nombre de la base y un color de `PALETA_PROGRAMAS`, y viajan en la respuesta.

## 4. Publicar

**API** (una vez, y cada que cambie `server/`), en el VPS `srv1574556.hstgr.cloud`:
1. `npm run api:build` y copiar el contenido de `server/dist/` a una carpeta del VPS (p. ej. `/var/www/obras-api/`).
2. Ahí, `cp .env.example .env` y poner la contraseña de `reportes_ps_lectura` (`REPORTES_PS_HOST=localhost`).
3. `pm2 start ecosystem.config.cjs && pm2 save` (proceso `obras-api`, puerto 3051, solo en 127.0.0.1).
4. El VPS usa **Apache** (no nginx): agregar el bloque de `server/apache-obras-api.conf` al `<VirtualHost *:443>` del sitio (hoy: `sicops-api-le-ssl.conf`; el API vive en `/opt/obras-api`, proceso PM2 `obras-api`), `sudo a2enmod proxy proxy_http`, `sudo apachectl configtest` y `sudo systemctl reload apache2`. Probar `https://srv1574556.hstgr.cloud/obras-api/salud` (debe responder JSON con `"ok":true`, no una página «Not Found» de Apache).

**Visor**:
1. Pruebas, `npm run build` y e2e sin fallas. La URL del API sale de `.env.production` (`VITE_OBRAS_API`).
2. `cd dist && zip -qr ../../OBRAS_deploy_AAAA-MM-DD.zip . -x '.DS_Store'`
3. Descomprimir en la carpeta `OBRAS/` del hosting (incluye `.htaccess`). Ya no lleva `datos/obras.geojson`.

## 5. Reglas

Español; no inventar datos; `reportes_ps` y las demás bases son de **solo lectura**; nunca mostrar credenciales; no recalcular `avance_pct`; referencias permanentes a obras por `clave_unica`, nunca por `obras.id`.

## Colores

Verde, amarillo, rojo y azul están **reservados para el estatus** (verde terminada, amarillo en proceso, rojo sin iniciar, azul inaugurada) y no se usan para programas: los programas van en morados, rosas, naranjas, cafés y grises (`CONOCIDOS` y `PALETA_PROGRAMAS` en `src/obras/modelo.ts`). En la tarjeta de la ciudad, «Color en el mapa» cambia entre programa y estatus. Una prueba de `npm run obras:test` revisa que ningún programa use un tono reservado.

## Organización por eje

El panel sigue el **índice del informe** (5 ejes y sus apartados, de 1.1 Utopías a 5.5 Infraestructura ciclista): en el filtro de programas (un clic en el eje elige todos sus programas), en el carrusel de alcaldías (obras por eje) y en la vista de alcaldía (bloques por eje, programas con su número de apartado). La ficha dice eje y apartado. El eje se asigna **por programa** en `EJES` (`src/obras/modelo.ts`), no con el campo «eje» de las bases, que pone el mismo programa en ejes distintos. Lo que no está en el índice (repavimentación, obras adicionales, pasos a desnivel…) va al final como «Otras obras». Colores de eje: los del informe, salvo el 3 (azul verdoso) y el 4 (verde), que se cambian por café y gris para no chocar con los colores del estatus.

## Observaciones de diseño a la ficha (GAM, 8 nov 2026)

- Menos color: el filete de arriba es morado liso, se quitó la barra de proporción por estatus y las tarjetas de estatus son blancas.
- «Obras por eje y programa». En el listado, cada programa trae sus totales: camina libre (luminarias y km), comunidad segura (luminarias), escuelas por nivel (CAI, preescolares, primarias, secundarias, CAM) y repavimentación (km pavimentados). Si alguna obra no trae el dato, se dice cuántas son.
- Nivel escolar: educación inicial (CAI, CCT 09DDI) va separada de preescolar (09DJN). La escuela que no trae CCT ni el nivel en el nombre aparece como «Nivel no registrado».
- Columna «Colonia (UT)»: son las **Unidades Territoriales IECM 2024** (pedido del 8 nov; fuente `ARCHIVOS DE TRABAJO /COLONIAS/Unidades_Territoriales_2024.geojson`, en el servidor `server/ut_cdmx_2024.geojson`). La API cruza el trazo de cada obra con las UT de su alcaldía y las entrega en la propiedad `ut2024`: para un punto, su UT; para una línea, las UT que recorre; para un polígono, las que cubre (se descartan los roces de borde de menos del 5 %). Sin ubicación, o si el trazo cae fuera de su alcaldía (`utFuera`), se muestra la colonia registrada. No lleva asterisco ni nota. Las diferencias con la colonia registrada están en `ANALISIS/cruce_colonias_ut2024_2026-11-08.csv`.
- La leyenda del mapa va por eje y programa, con el número de obras entre paréntesis.
- Mapa (8 nov 2026): con una alcaldía elegida, las líneas que cruzan varias alcaldías (Circuito Interior, ejes, Metrobús) se dibujan solo con su tramo dentro de ella, y su marcador va a ese tramo (`recortarLinea` en `Mapa.tsx`, con el límite INEGI de la alcaldía). Al elegir la obra se ve completa. Los km y alcances no cambian.

**Ficha rápida: confirmación y tramo dentro de la alcaldía (9 nov 2026, publicado):**
- Antes del PDF se abre «¿Deseas generar este reporte?» (`ConfirmarReporte.tsx`) con alcaldía o alcance, estatus y años, cada uno nombrado (sin «Todos»).
- En la ficha de alcaldía, las obras de línea que cruzan a otras alcaldías (Repavimentación y Camina libre: 44 obras el 9 nov) cuentan solo su tramo dentro (`tramos.ts`, `parteEnAlcaldia`): km = longitud registrada × fracción del trazo dentro; luminarias estimadas en la misma proporción. La cifra recortada lleva «*» (sin «≈») y al final del listado: «* Dato proporcional de acuerdo a la longitud total de la obra en la alcaldía.» Bajo el nombre dice «2.21 de 2.87 km» y el total del programa «10.58 km dentro de la alcaldía» ; el total del programa ya no lleva nota (el usuario la quitó). Camina libre recorta luminarias y km (antes sus km iban completos; el usuario pidió recortarlos también el 9 nov); su total de km suma los completos y los tramos. La ficha por programa (toda la Ciudad) cuenta todo completo. Comprobado: en 41 de 44 obras las fracciones de sus alcaldías suman 100 %; en 3, un pedazo del trazo cae en una alcaldía que no está en su registro y no se cuenta en ninguna.

**Vista de administrador (11 nov 2026):** `/OBRAS/admin/` pide usuario y contraseña y, con sesión, muestra el visor con «Crear reporte» y «Crear ficha». La API valida el acceso (`server/admin.mts`; la contraseña solo existe como huella scrypt en el `.env` del servidor, escrita con `node admin-clave.mjs <USUARIO>`). Visor: `Acceso.tsx`, `sesionAdmin.ts`, prop `admin` de `App`. El creador se descarga solo al abrirlo (chunk aparte). Pruebas: `scripts/obras/admin.test.ts`.

**«Crear reporte» (9 nov 2026, revisado el 10 nov; en el visor público oculto, en `/OBRAS/admin/` con sesión):** En la ficha de alcaldía aplica el mismo recorte por tramo y asteriscos que la ficha rápida, y no pinta notas de faltantes. Desde el 10 nov, el paso 4 permite **hojas extra** (texto, imágenes y videos como liga + portada, colocadas «después de» cualquier hoja) y **notas libres** bajo el resumen y bajo cada programa (`HojasExtra.tsx`, `colocarExtras` en `opciones.ts`). Lo agregado no se guarda: dura mientras el creador esté abierto. reporte completo y configurable, aparte de la ficha rápida (botón «Reporte», que no cambia). Botón «Crear reporte» en la Ciudad (arranca con los filtros del visor) y en cada alcaldía (con esa alcaldía elegida). Modelo: el «Crear reporte» del SIG SOBSE (módulo de predios, `opcionesReporte.ts`). Código en `src/obras/creador/`:
- `opciones.ts` (puro, con pruebas en `scripts/obras/creador.test.ts`): filtros (alcaldías, colonias UT 2024, ejes, años, estatus, programas desmarcables, obras quitadas y corregidas solo para el reporte), conteos que respetan los demás filtros, reglas automáticas (agrupado, columnas que se esconden, orden), montos, textos automáticos y lo que se recuerda (solo estilo y listado, en `localStorage` `obras-crear-reporte-estilo-v1`).
- `CreadorReporte.tsx` + `creador.css`: 4 pasos (qué obras entran · qué hojas lleva · cómo va el listado · textos y estilo) y vista previa en vivo, que es el reporte mismo; se guarda como PDF con «Imprimir» y se descarga en Excel.
- `FichaCompleta.tsx`: hojas Portada, Presentación, Resumen, Obras por eje y programa, Listado, Mapa(s), Alcances e información general, Observaciones/Elaboró. Usa `reporte.css` y los ayudantes exportados de `Reporte.tsx`.
- `mapaReporte.ts`: mapa propio fuera de pantalla con SOLO las obras del reporte (uno con todas, uno por alcaldía o los dos; de cerca o toda la CDMX; por programa o por estatus); usa `recortarLinea`, `ALCALDIA_POR_NOMBRE`, `CIUDAD` exportados de `Mapa.tsx`.
- `excel.ts` + `escribirXlsx.ts` (copia del SIG SOBSE, usa `fflate`, ahora dependencia directa): hojas «Resumen» (criterios, cifras con fórmulas, por programa y por alcaldía) y «Obras».
- Montos: opción apagada al abrir; monto = indicador «Monto de inversión» (SIG SOBSE); las UT de Yólotl cuentan el monto del pueblo una vez; avisos: sin monto, < $50,000, repetido en el programa. No hay datos de contratos de SICOPS en el API, así que no se suma «por contrato».
- Metas «por definir» (Parques Alegría, Puentes peatonales): no se listan, pero el reporte de toda la Ciudad las menciona para cuadrar con el marcador del visor (2,298 + 49 = 2,347 el 9 nov).
- Formato de la ficha (selector arriba de los pasos; `FORMATOS` en `opciones.ts`): Ficha territorial (la de siempre), Ficha ejecutiva (sin listado), Ficha completa (portada, alcances, un mapa por alcaldía), Ficha por programa (mapa de la CDMX por estatus, listado por alcaldía), Listado para revisión del área (por alcaldía y programa, con clave) y Seguimiento de avance (por estatus, de mayor a menor avance). Solo acomodan hojas, mapa y listado; los filtros, textos y estilo no cambian. Formatos según el tipo de ficha (ver abajo).
- **Tipos de ficha** (selector arriba del creador; `TIPOS`, `faltaElegir`, `obrasDeFicha`, `autos` en `opciones.ts`). Cada tipo cambia los filtros del paso 1, las hojas, los formatos y los textos automáticos:
  - *Alcaldía*: se eligen alcaldías (obligatorio); luego programas, ejes, años, estatus. Formatos: territorial, ejecutiva, completa, revisión, avance.
  - *Programa*: se eligen programas (arrancan sin marcar); alcaldías opcionales (sin marcar = toda la Ciudad). Formato propio «Ficha de programa» (mapa de la CDMX por estatus). Solo aquí aplica la nota de metas «por definir».
  - *UT*: Unidades Territoriales IECM 2024 **por ubicación** (`ut2024` de la API; `utsDe`). **Primero la alcaldía** (obligatoria), luego sus UT en lista o en el mapa pequeño (`MapaElegir.tsx`: clic en el polígono; las grises no tienen obras). El mapa impreso dibuja el contorno de las UT elegidas y se encuadra a ellas.
  - *Colonia*: la colonia **como se capturó** en SIG SOBSE o SICOPS (`coloniaRegistrada`; `coloniaRegDe`), aunque el punto caiga en otra. **Primero la alcaldía**, luego la colonia en lista o con clic en una obra del mapa pequeño (marca la colonia con la que se capturó).
  - Al cambiar de tipo, la alcaldía elegida se conserva (en programa y obra acota; en UT y colonia es el paso 1).
  - Polígonos de UT para el creador: `public/capas/ut2024/<alcaldía>.geojson`, generados de `server/ut_cdmx_2024.geojson` con `node scripts/obras/partir_ut2024.mjs` (volver a correrlo si cambia esa capa); los carga `utCapa.ts` solo para la alcaldía elegida.
  - *Obra*: alcaldía opcional (muestra sus obras en la lista y en el mapa pequeño para elegirla con clic); se busca y elige una obra (también con el botón «Crear ficha» en la ficha de cada obra del visor). Hojas propias (`ORDEN_HOJAS_OBRA`, `FichaObra.tsx`): datos y avance, información general y alcances, mapa con círculo del radio y obras cercanas (250 m a 2 km, opcional solo del mismo programa; distancia en línea recta entre puntos de referencia). Sin fotos (decisión del 9 nov). Excel: hojas «Obra», «Alcances», «Obras cercanas».
- **Tipo de hoja** (paso 2; `PAPELES`, `ORIENTACIONES`, `medidasHoja` en `opciones.ts`): carta, oficio (21.6 × 34 cm) o doble carta; orientación mixta (texto vertical y mapa horizontal, la de siempre), todo vertical (mapa arriba, leyenda abajo en 3 columnas) o todo horizontal. El creador inyecta las reglas `@page` y las medidas de `.rp-hoja` según lo elegido; el mapa se dibuja del tamaño exacto de su recuadro.
- **Mapa base** (paso 2, sección Mapa; `BASES_MAPA`): gris claro (el del visor), calles a color, topográfico, satélite (Esri) o sin mapa base. La atribución va al pie del mapa impreso. Papel, orientación y mapa base se recuerdan con el estilo.
- Ejemplos generados en local: `ARCHIVOS DE TRABAJO /Ejemplos fichas por tipo 2026-11-09/`.
