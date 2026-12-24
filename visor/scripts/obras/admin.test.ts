// Acceso de administrador (server/admin.mts + server/admin-clave.mjs). Sin bases ni red externa.
//   node --import tsx --test scripts/obras/admin.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { Intentos, claveCorrecta, firmarSesion, leerSesion, rutasAdmin } from '../../server/admin.mts';
import { conAdmin, huellaClave, leerEnv, lugarCuenta } from '../../server/admin-clave.mjs';
import { cuentasAdmin } from '../../server/admin.mts';

const PRUEBA = 'clave-de-prueba-123';

test('la huella de admin-clave.mjs la reconoce la API y no guarda la contraseña', () => {
  const h = huellaClave(PRUEBA);
  assert.match(h, /^scrypt:[\w-]+:[\w-]+$/);
  assert.ok(!h.includes(PRUEBA));
  assert.equal(claveCorrecta(PRUEBA, h), true);
  assert.equal(claveCorrecta(PRUEBA + 'x', h), false);
  assert.equal(claveCorrecta('', h), false);
  assert.equal(claveCorrecta(PRUEBA, 'scrypt:abc'), false);
  assert.equal(claveCorrecta(PRUEBA, ''), false);
  assert.notEqual(huellaClave(PRUEBA), h, 'cada huella lleva su propia sal');
});

test('sesión firmada: válida, alterada, vencida o con otra llave', () => {
  const t = firmarSesion({ usuario: 'SIPRO_ADMIN', vence: Date.now() + 60_000 }, 'llave');
  assert.equal(leerSesion(t, 'llave')?.usuario, 'SIPRO_ADMIN');
  assert.equal(leerSesion(t, 'otra'), null);
  const [c, f] = t.split('.');
  const alterado = Buffer.from(JSON.stringify({ u: 'SIPRO_ADMIN', v: Date.now() + 9e9 })).toString('base64url');
  assert.equal(leerSesion(`${alterado}.${f}`, 'llave'), null);
  assert.equal(leerSesion(`${c}.${f}.x`, 'llave'), null);
  assert.equal(leerSesion(firmarSesion({ usuario: 'A', vence: Date.now() - 1 }, 'llave'), 'llave'), null);
  assert.equal(leerSesion('basura', 'llave'), null);
});

test('límite de intentos por IP y en total', () => {
  const i = new Intentos(60_000, 5, 8);
  const t0 = 1_000_000;
  for (let k = 0; k < 4; k++) i.falla('a', t0 + k);
  assert.equal(i.espera('a', t0 + 10), 0);
  i.falla('a', t0 + 5);
  assert.ok(i.espera('a', t0 + 10) > 0, 'a la quinta falla espera');
  assert.equal(i.espera('b', t0 + 10), 0, 'otra IP sigue pudiendo');
  assert.equal(i.espera('a', t0 + 60_100), 0, 'pasada la ventana, puede otra vez');
  i.acierto('a');
  for (let k = 0; k < 8; k++) i.falla(`ip${k}`, t0 + 100 + k);
  assert.ok(i.espera('nueva', t0 + 200) > 0, 'muchas fallas en total frenan a todos');
});

test('conAdmin reemplaza solo las líneas ADMIN_* del .env', () => {
  const antes = 'REPORTES_PS_HOST=h\nADMIN_USUARIO=viejo\nOTRA=1\n';
  const uno = conAdmin(antes, { ADMIN_USUARIO: 'SIPRO_ADMIN', ADMIN_CLAVE: 'scrypt:a:b', ADMIN_SECRETO: 's' });
  assert.match(uno, /^REPORTES_PS_HOST=h\nOTRA=1\n/);
  assert.equal(uno.match(/ADMIN_USUARIO=/g)?.length, 1);
  const dos = conAdmin(uno, { ADMIN_USUARIO: 'SIPRO_ADMIN', ADMIN_CLAVE: 'scrypt:c:d', ADMIN_SECRETO: 't' });
  assert.equal(dos.match(/# Acceso de administrador/g)?.length, 1, 'el comentario no se repite');
  assert.match(dos, /ADMIN_CLAVE=scrypt:c:d/);
  assert.ok(!dos.includes('scrypt:a:b'));
  assert.equal(conAdmin('', { ADMIN_USUARIO: 'X' }).split('\n')[0], '# Acceso de administrador del visor (admin-clave.mjs)');
});

test('rutas: entrar, sesión, intentos y sin configurar', async () => {
  const app = express();
  rutasAdmin(app, '/api', { ADMIN_USUARIO: 'SIPRO_ADMIN', ADMIN_CLAVE: huellaClave(PRUEBA), ADMIN_SECRETO: 'llave' } as NodeJS.ProcessEnv);
  const sin = express();
  rutasAdmin(sin, '/api', {} as NodeJS.ProcessEnv);
  const abrir = (a: express.Express) => new Promise<{ url: string; cerrar: () => void }>((r) => { const s = a.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}/api/admin`, cerrar: () => s.close() })); });
  const A = await abrir(app), B = await abrir(sin);
  const entrar = (u: string, usuario: string, clave: string) => fetch(`${u}/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }) });
  try {
    assert.equal((await entrar(B.url, 'SIPRO_ADMIN', PRUEBA)).status, 503);
    assert.equal((await entrar(A.url, 'SIPRO_ADMIN', 'mala')).status, 401);
    assert.equal((await entrar(A.url, 'OTRO', PRUEBA)).status, 401);
    const ok = await entrar(A.url, 'sipro_admin', PRUEBA);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    const s = await ok.json();
    assert.equal(s.usuario, 'SIPRO_ADMIN');
    assert.ok(s.vence > Date.now() + 7 * 3600_000);
    assert.ok(!JSON.stringify(s).includes(PRUEBA));
    assert.equal((await fetch(`${A.url}/sesion`, { headers: { Authorization: `Bearer ${s.token}` } })).status, 200);
    assert.equal((await fetch(`${A.url}/sesion`, { headers: { Authorization: `Bearer ${s.token}x` } })).status, 401);
    assert.equal((await fetch(`${A.url}/sesion`)).status, 401);
    for (let k = 0; k < 5; k++) await entrar(A.url, 'SIPRO_ADMIN', 'mala');
    const frenado = await entrar(A.url, 'SIPRO_ADMIN', PRUEBA);
    assert.equal(frenado.status, 429, 'tras 5 fallas, ni la correcta pasa hasta que acabe la espera');
    assert.ok(Number(frenado.headers.get('retry-after')) > 0);
  } finally {
    A.cerrar(); B.cerrar();
  }
});

test('varias cuentas (26 nov 2026): lista para elegir sin huellas, cada quien con su contraseña', async () => {
  const OTRA = 'otra-clave-de-prueba-456';
  const env = { ADMIN_USUARIO: 'SIPRO_ADMIN', ADMIN_CLAVE: huellaClave(PRUEBA), ADMIN_USUARIO_2: 'MIGUEL_ROSAS', ADMIN_CLAVE_2: huellaClave(OTRA), ADMIN_NOMBRE_2: 'Mtro. Miguel Rosas', ADMIN_SECRETO: 'llave' } as NodeJS.ProcessEnv;
  assert.deepEqual(cuentasAdmin(env).map((c) => [c.usuario, c.nombre]), [['SIPRO_ADMIN', 'SIPRO_ADMIN'], ['MIGUEL_ROSAS', 'Mtro. Miguel Rosas']]);
  assert.equal(cuentasAdmin({ ...env, ADMIN_CLAVE_2: 'sin-huella' }).length, 1, 'sin huella válida no cuenta');
  const app = express();
  rutasAdmin(app, '/api', env);
  const srv = await new Promise<{ url: string; cerrar: () => void }>((r) => { const x = app.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${(x.address() as { port: number }).port}/api/admin`, cerrar: () => x.close() })); });
  const entrar = (usuario: string, clave: string) => fetch(`${srv.url}/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }) });
  try {
    const l = await (await fetch(`${srv.url}/usuarios`)).json();
    assert.deepEqual(l, [{ usuario: 'SIPRO_ADMIN', nombre: 'SIPRO_ADMIN' }, { usuario: 'MIGUEL_ROSAS', nombre: 'Mtro. Miguel Rosas' }]);
    assert.ok(!JSON.stringify(l).includes('scrypt'));
    assert.equal((await entrar('MIGUEL_ROSAS', PRUEBA)).status, 401, 'la contraseña de otra cuenta no sirve');
    const ok = await entrar('miguel_rosas', OTRA);
    assert.equal(ok.status, 200);
    const s = await ok.json();
    assert.equal(s.usuario, 'MIGUEL_ROSAS');
    assert.equal(s.nombre, 'Mtro. Miguel Rosas');
    const ses = await (await fetch(`${srv.url}/sesion`, { headers: { Authorization: `Bearer ${s.token}` } })).json();
    assert.equal(ses.nombre, 'Mtro. Miguel Rosas');
    assert.equal((await entrar('SIPRO_ADMIN', PRUEBA)).status, 200, 'la cuenta de siempre sigue');
  } finally {
    srv.cerrar();
  }
  // Script: la cuenta nueva va en _2 sin tocar la primera; la que ya existe se queda en su lugar.
  const antes = leerEnv('OTRA=1\nADMIN_USUARIO=SIPRO_ADMIN\nADMIN_CLAVE=scrypt:a:b\nADMIN_SECRETO=llave\n');
  assert.deepEqual(lugarCuenta(antes, 'MIGUEL_ROSAS'), { sufijo: '_2', nueva: true });
  assert.deepEqual(lugarCuenta(antes, 'sipro_admin'), { sufijo: '', nueva: false });
  const texto = conAdmin('OTRA=1\nADMIN_USUARIO=SIPRO_ADMIN\nADMIN_CLAVE=scrypt:a:b\nADMIN_SECRETO=llave\n', { ADMIN_USUARIO_2: 'MIGUEL_ROSAS', ADMIN_CLAVE_2: 'scrypt:c:d', ADMIN_NOMBRE_2: 'Mtro. Miguel Rosas', ADMIN_SECRETO: 'llave' });
  const despues = leerEnv(texto);
  assert.equal(despues.ADMIN_USUARIO, 'SIPRO_ADMIN');
  assert.equal(despues.ADMIN_CLAVE, 'scrypt:a:b');
  assert.equal(despues.ADMIN_SECRETO, 'llave');
  assert.equal(despues.ADMIN_USUARIO_2, 'MIGUEL_ROSAS');
  assert.equal(despues.ADMIN_NOMBRE_2, 'Mtro. Miguel Rosas');
  assert.equal(despues.OTRA, '1');
});

test('comentarios de obras: solo con sesión de administrador', async () => {
  const E = { ADMIN_USUARIO: 'PRUEBA', ADMIN_CLAVE: huellaClave(PRUEBA), ADMIN_SECRETO: 'llave-de-prueba' } as unknown as NodeJS.ProcessEnv;
  const app = express();
  rutasAdmin(app, '/api', E, async () => [{ clave: 'X', texto: 'hola' }]);
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const u = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/admin`;
  try {
    assert.equal((await fetch(`${u}/comentarios`)).status, 401);
    assert.equal((await fetch(`${u}/comentarios`, { headers: { Authorization: 'Bearer basura' } })).status, 401);
    const { token } = await (await fetch(`${u}/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'PRUEBA', clave: PRUEBA }) })).json();
    assert.ok(token);
    const r = await fetch(`${u}/comentarios`, { headers: { Authorization: `Bearer ${token}` } });
    assert.deepEqual(await r.json(), [{ clave: 'X', texto: 'hola' }]);
    assert.equal((await fetch(`${u}/sesion`, { headers: { Authorization: `Bearer ${token}` } })).status, 200);
  } finally { srv.close(); }
});

test('proyectos de SIPRO (7 dic 2026): solo con sesión; sin archivo en el servidor, 503', async () => {
  const E = { ADMIN_USUARIO: 'PRUEBA', ADMIN_CLAVE: huellaClave(PRUEBA), ADMIN_SECRETO: 'llave-de-prueba' } as unknown as NodeJS.ProcessEnv;
  const datos = { corte: '2026-12-07 16:50', leidoSipro: null, proyectos: [{ id: 18, avance: 14.3 }], parejas: [{ id: 18, clave: 'X' }] };
  let hay = true;
  const app = express();
  rutasAdmin(app, '/api', E, async () => [], async () => { if (!hay) throw new Error('ENOENT'); return datos; });
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const u = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/admin`;
  try {
    assert.equal((await fetch(`${u}/sipro`)).status, 401);
    const { token } = await (await fetch(`${u}/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'PRUEBA', clave: PRUEBA }) })).json();
    const r = await fetch(`${u}/sipro`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), datos);
    hay = false;
    assert.equal((await fetch(`${u}/sipro`, { headers: { Authorization: `Bearer ${token}` } })).status, 503);
  } finally { srv.close(); }
});
