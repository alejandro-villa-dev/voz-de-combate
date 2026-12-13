// Arma el paquete que se publica en AWS Amplify Hosting: node tools/build-deploy.mjs
//
// Copia SOLO lo que el juego sirve (lo mismo que tools/serve.mjs) a .deploy/site y lo comprime en
// .deploy/voz-de-combate.zip. Así nunca se suben herramientas, documentos, originales pesados,
// archivos de configuración ni nada que no sea el juego. La carpeta .deploy/ no se versiona.
import { cpSync, existsSync, mkdirSync, rmSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, '.deploy');
const SITE = join(OUT, 'site');
const ZIP = join(OUT, 'voz-de-combate.zip');

// diagnostico-voz.html es una herramienta de desarrollo: solo se usa en local
const PUBLISH = ['index.html', '404.html', 'manifest.webmanifest', 'sw.js', 'css', 'src', 'assets', 'legal'];

// El reconocedor de voz no está en git: sin él, el juego funcionaría peor en AWS
for (const f of ['assets/voz/vosk.js', 'assets/voz/modelo-es.tar.gz']) {
  if (!existsSync(join(ROOT, f))) throw new Error(`Falta ${f}: ejecuta primero node tools/get-vosk.mjs`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(SITE, { recursive: true });
for (const item of PUBLISH) cpSync(join(ROOT, item), join(SITE, item), { recursive: true });

// Zip con rutas «/» (las rutas «\» de Windows rompen el sitio en Amplify)
// En Windows se usa su propio tar (bsdtar, sabe hacer zip); el de Git Bash no.
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';
execFileSync(TAR, ['-a', '-c', '-f', '../voz-de-combate.zip', ...readdirSync(SITE)], { cwd: SITE, stdio: 'inherit' });

let files = 0;
let bytes = 0;
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else {
      files++;
      bytes += statSync(p).size;
    }
  }
};
walk(SITE);
console.log(`Paquete listo: ${files} archivos, ${(bytes / 1024 / 1024).toFixed(2)} MB → ${ZIP}`);
console.log(`Zip: ${(statSync(ZIP).size / 1024 / 1024).toFixed(2)} MB`);
