const { spawn } = require('child_process');
const path = require('path');

const PUERTOS = { gateway: 8080, catalogo: 18081, inventario: 18082, pedidos: 18083, pagos: 18084 };
const URLS_INTERNAS = {
  CATALOGO_URL: `http://127.0.0.1:${PUERTOS.catalogo}`,
  INVENTARIO_URL: `http://127.0.0.1:${PUERTOS.inventario}`,
  PEDIDOS_URL: `http://127.0.0.1:${PUERTOS.pedidos}`,
  PAGOS_URL: `http://127.0.0.1:${PUERTOS.pagos}`,
};

const ORDEN = ['catalogo', 'inventario', 'pagos', 'pedidos', 'gateway'];
const PUERTO_GATEWAY = Number(process.env.PORT || PUERTOS.gateway);
let deteniendo = false;

function puertoDe(nombre) {
  return nombre === 'gateway' ? PUERTO_GATEWAY : PUERTOS[nombre];
}

function lanzar(nombre) {
  const hijo = spawn(process.execPath, [path.join(__dirname, nombre, 'index.js')], {
    env: { ...process.env, ...URLS_INTERNAS, PORT: String(puertoDe(nombre)), HOST: nombre === 'gateway' ? (process.env.HOST || '0.0.0.0') : '127.0.0.1' },
    stdio: 'inherit',
  });
  hijo.on('exit', (codigo) => {
    if (deteniendo) return;
    console.log(`[iniciar] el servicio de ${nombre} termino (codigo ${codigo}), se reinicia en 1 s`);
    setTimeout(() => { hijos[nombre] = lanzar(nombre); }, 1000);
  });
  return hijo;
}

const hijos = {};
for (const nombre of ORDEN) hijos[nombre] = lanzar(nombre);

function detener() {
  deteniendo = true;
  for (const hijo of Object.values(hijos)) hijo.kill();
  process.exit(0);
}

process.on('SIGINT', detener);
process.on('SIGTERM', detener);

setTimeout(() => console.log(`\n[iniciar] Abre http://127.0.0.1:${PUERTO_GATEWAY} en el navegador. Ctrl+C detiene todo.\n`), 500);
