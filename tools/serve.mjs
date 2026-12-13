// Servidor estático local sin dependencias: node tools/serve.mjs [puerto]
// Abre http://localhost:8080 en Chrome (localhost es origen seguro: permite el micrófono).
// Android por USB: `adb reverse tcp:8080 tcp:8080` y abre http://localhost:8080 en el teléfono.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.gz': 'application/gzip',
};
// Solo se sirve lo que usa el juego (no los originales pesados ni herramientas)
const ALLOWED = ['index.html', '404.html', 'diagnostico-voz.html', 'manifest.webmanifest', 'sw.js', 'css', 'src', 'assets', 'legal'];

/** Página 404 (igual que en AWS): cualquier dirección que no existe, sin revelar qué se pidió. */
async function notFound(res) {
  try {
    const body = await readFile(join(ROOT, '404.html'));
    res.writeHead(404, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}

// Misma política de seguridad (CSP) que en AWS, leída de infra/amplify/custom-headers.yml
const CSP = (await readFile(join(ROOT, 'infra', 'amplify', 'custom-headers.yml'), 'utf8'))
  .match(/Content-Security-Policy'\s*\n\s*value:\s*"([^"]+)"/)?.[1]
  ?.replace(/;\s*upgrade-insecure-requests/, ''); // en local no hay https

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

createServer(async (req, res) => {
  // Registro de depuración del juego (?debug): solo desde este mismo equipo, se muestra en consola
  if (req.method === 'POST' && req.url === '/__log') {
    if (!LOOPBACK.includes(req.socket.remoteAddress)) {
      res.writeHead(403).end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      if (body.length < 65536) body += c;
    });
    req.on('end', () => {
      for (const line of body.split('\n')) if (line.trim()) console.log(`[juego] ${line}`);
      res.writeHead(204).end();
    });
    return;
  }
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    const rel = file.slice(ROOT.length + 1);
    if (!file.startsWith(ROOT + sep) || !ALLOWED.some((a) => rel === a || rel.startsWith(a + sep))) {
      await notFound(res);
      return;
    }
    if (!(await stat(file)).isFile()) throw new Error('no file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ...(CSP && { 'Content-Security-Policy': CSP }),
    });
    res.end(body);
  } catch {
    await notFound(res);
  }
}).listen(PORT, () => console.log(`Voz de Combate en http://localhost:${PORT}`));
