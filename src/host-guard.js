// El juego solo se ejecuta en desarrollo local y en el alojamiento oficial en AWS.
// En cualquier otro dominio (GitHub Pages, copias, espejos) muestra un aviso y no arranca.

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
// Dominios de AWS donde se publica el juego (Amplify Hosting y CloudFront)
const AWS_SUFFIXES = ['.amplifyapp.com', '.cloudfront.net'];
// Si se usa un dominio propio en AWS, añadirlo aquí
const CUSTOM_DOMAINS = [];

export function isAllowedHost(hostname = location.hostname) {
  const h = hostname.toLowerCase();
  if (LOCAL.includes(h)) return true;
  // Red local para probar en Android durante el desarrollo (192.168.x.x / 10.x.x.x)
  if (/^(192\.168|10)\.\d+\.\d+(\.\d+)?$/.test(h)) return true;
  if (CUSTOM_DOMAINS.includes(h)) return true;
  return AWS_SUFFIXES.some((s) => h.endsWith(s));
}

export function blockIfNotAllowed() {
  if (isAllowedHost()) return false;
  document.body.innerHTML = `
    <main style="max-width:520px;margin:15vh auto;padding:24px;text-align:center;color:#f5f1e3;font-family:system-ui,sans-serif">
      <h1 style="color:#ffd34d">Voz de Combate</h1>
      <p>Esta copia no es la versión oficial del juego.</p>
      <p>Voz de Combate se juega solo en su alojamiento oficial en AWS. Busca el enlace en el
        <a style="color:#ffd34d" href="https://github.com/alejandro-villa-dev/voz-de-combate">repositorio del proyecto</a>.</p>
      <p style="opacity:.7;font-size:.9em">Proyecto para la Hackathon AWS desde Cero de Código Facilito.</p>
    </main>`;
  return true;
}
