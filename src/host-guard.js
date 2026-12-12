// El juego solo se ejecuta en desarrollo local y en el alojamiento oficial en AWS.
// En cualquier otro dominio (GitHub Pages, copias, espejos) muestra un aviso y no arranca.

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
// Alojamiento oficial en AWS Amplify Hosting (dirección exacta: otras copias en Amplify o
// CloudFront tampoco arrancan). Si se agrega un dominio propio en AWS, añadirlo aquí.
const OFFICIAL_HOSTS = ['main.d2o7sezz9dnx0z.amplifyapp.com'];

export function isAllowedHost(hostname = location.hostname) {
  const h = hostname.toLowerCase();
  if (LOCAL.includes(h)) return true;
  // Red local para probar en Android durante el desarrollo (192.168.x.x / 10.x.x.x)
  if (/^(192\.168|10)\.\d+\.\d+(\.\d+)?$/.test(h)) return true;
  return OFFICIAL_HOSTS.includes(h);
}

export function blockIfNotAllowed() {
  if (isAllowedHost()) return false;
  console.warn(`[Voz de Combate] Dirección no oficial (${location.hostname}): el juego solo funciona en su alojamiento de AWS`);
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
