// npm run obras:e2e — recorrido en navegador con el API (npm run api) y el visor (npm run dev) corriendo:
//   OBRAS_URL=http://127.0.0.1:3050/OBRAS/ npm run obras:e2e

import { chromium } from 'playwright';

const U = process.env.OBRAS_URL ?? 'http://127.0.0.1:3050/OBRAS/';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errores = [];
p.on('pageerror', (e) => errores.push(e.message));
const pedidas = [];
p.on('request', (r) => pedidas.push(r.url()));
let fallas = 0;
const ok = (nombre, c) => { console.log(`${c ? '✓' : '✗'} ${nombre}`); if (!c) fallas++; };
const texto = (sel) => p.$eval(sel, (e) => e.innerText);
const numero = async () => Number((await texto('.ob-totales .ut-explorador-total b')).replace(/,/g, ''));

await p.addInitScript(() => sessionStorage.clear());
await p.goto(`${U}#/`, { waitUntil: 'load' });
await p.waitForSelector('.ob-ciudad', { timeout: 30000 });
const total = await numero();
ok(`ciudad: todas las obras de las dos bases (${total})`, total > 2000);
ok('datos: las obras llegan del API en vivo (no de un archivo)', pedidas.some((u) => /\/api\/obras|\/obras-api\/obras/.test(u)) && !pedidas.some((u) => u.includes('obras.geojson')));
ok('ciudad: dice cuándo se actualizó reportes_ps', (await texto('.ob-corte')).includes('reportes_ps'));
ok('ciudad: sin inversión total en la tarjeta', !(await p.$('.ob-totales .ob-monto')));
ok('ciudad: buscador de programas', !!(await p.$('.ob-busca input')));
ok('ciudad: carrusel de alcaldías', !!(await p.$('.ob-carrusel .ut-ca-columna')));
await p.waitForFunction(() => document.querySelectorAll('.ut-rotulo-alcaldia').length === 16, null, { timeout: 30000 });
ok('mapa: 16 alcaldías navegables', true);

await p.click('.ob-segmentos button:has-text("Sin iniciar")');
const sinIniciar = await numero();
ok(`filtro: sin iniciar (${sinIniciar})`, sinIniciar > 0 && sinIniciar < total);
await p.fill('.ob-busca input', 'cablebus');
ok('filtro: el buscador deja solo Cablebús', (await p.$$('.ob-programas li')).length === 1);
await p.fill('.ob-busca input', '');
await p.click('.ob-limpiar');
ok('filtro: quitar filtros vuelve al total', (await numero()) === total);

await p.click('.ut-rotulo-alcaldia:has-text("Coyoacán")');
await p.waitForSelector('.ut-alcaldia-cab');
ok('alcaldía: abre Coyoacán con sus obras por programa', (await texto('.ut-alcaldia-cab')).includes('Coyoacán') && (await p.$$('.ob-grupo')).length > 3);
const primera = await p.$('.ob-grupo .ut-lista-btn');
await primera.click();
await p.waitForSelector('.ut-ficha .ut-titulo');
ok('ficha: abre la obra con su programa, avance y ubicación', !!(await p.$('.ob-programa')) && !!(await p.$('.ob-avance')) && /ubicación/i.test(await texto('.ut-ficha')) && !!(await p.$('.ob-eje')));
await p.keyboard.press('Escape');
await p.waitForSelector('.ut-alcaldia-cab');
ok('teclado: Esc regresa a la alcaldía', true);

// Obra en las dos bases: se muestra el avance más reciente y se dice que también está en la otra.
await p.goto(`${U}#/obra/PLATSOBSE_DGOT_CABLEBUS_LINEA_4_3`, { waitUntil: 'load' });
await p.waitForSelector('.ob-avance', { timeout: 30000 });
const av = await texto('.ob-avance');
ok('avance: porcentaje, fecha y fuente', /31[.,]7\s*%/.test(av) && av.includes('SICOPS'));
ok('avance: menciona el registro de la otra base', av.includes('También registrada en SIG SOBSE'));
await p.waitForSelector('.ut-previa .ut-carrusel');
await p.click('.ut-previa .ut-carrusel-marco');
await p.waitForSelector('.ut-consulta .ut-visor img');
ok('fotos: la galería abre', true);
await p.keyboard.press('Escape');
ok('fotos: Esc cierra la galería', !(await p.$('.ut-consulta')));

// Alcances e información general en la ficha.
await p.goto(`${U}#/obra/${encodeURIComponent('PLATSOBSE_DGCOP_1_2_3_ESCUELAS_15_DE_SEPTIEMBRE_09DPR1580S_09DPR1580S')}`, { waitUntil: 'load' });
await p.waitForSelector('.ob-alcances', { timeout: 30000 });
ok('ficha: información general (monto, alumnos)', /Monto de inversión/.test(await texto('.ob-info')) && /alumnos/.test(await texto('.ob-info')));
const antes = (await p.$$('.ob-alcances-lista li')).length;
await p.click('.ob-ver-mas');
const despues = (await p.$$('.ob-alcances-lista li')).length;
ok(`ficha: alcances de obra (${antes} → ${despues} al ver todos)`, antes === 6 && despues === 11);

ok('sin errores de página', errores.length === 0);
if (errores.length) console.log(errores.slice(0, 5));
await b.close();
console.log(fallas ? `\n${fallas} falla(s)` : '\nRecorrido completo sin fallas');
process.exit(fallas ? 1 : 0);
