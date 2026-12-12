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
};
// Solo se sirve lo que usa el juego (no los originales pesados ni herramientas)
const ALLOWED = ['index.html', 'diagnostico-voz.html', 'manifest.webmanifest', 'sw.js', 'css', 'src', 'assets', 'legal'];

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    const rel = file.slice(ROOT.length + 1);
    if (!file.startsWith(ROOT + sep) || !ALLOWED.some((a) => rel === a || rel.startsWith(a + sep))) {
      res.writeHead(404).end('No encontrado');
      return;
    }
    if (!(await stat(file)).isFile()) throw new Error('no file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}).listen(PORT, () => console.log(`Voz de Combate en http://localhost:${PORT}`));
