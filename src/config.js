// Configuración central del juego. Los valores son ajustables durante las pruebas.

/** Versión del juego (se muestra en el menú; historial en CHANGELOG.md). */
export const GAME_VERSION = '1.4.0';

export const VIEW = {
  width: 540, // resolución lógica del marco 9:16 completo
  height: 960,
  hudHeight: 72, // franja inferior del HUD (dentro del 9:16)
};
VIEW.playHeight = VIEW.height - VIEW.hudHeight; // área jugable (cámara, carriles, colisiones)

export const PLAYER = {
  lanesPerSide: 4, // 4 → 9 carriles (-4..+4). Probar 5 (11) y 6 (13).
  laneMargin: 34, // margen lateral para que el sprite completo quepa en los extremos
  size: 64, // tamaño del sprite en px lógicos
  hitRadius: 18,
  baseY: VIEW.playHeight - 110, // altura habitual del avión
  laneMoveSpeed: 900, // px/s al cambiar de carril por orden
  returnDelay: 1.5, // s sin órdenes de movimiento antes de volver al centro
  returnSpeed: 260, // px/s del retorno suave al carril 0
  invulnerable: 1.6, // s de invulnerabilidad tras perder una vida
  hitsPerLife: 3, // disparos que aguanta cada vida (el avión se pone rojo con cada uno)
  hitInvulnerable: 0.35, // s de gracia tras recibir un disparo (evita dos impactos a la vez)
};

export const WEAPON = {
  charges: 3,
  shotsPerBurst: 6,
  burstDuration: 1, // s: 6 disparos en 1 s (uno cada 1/6 s)
  reloadTime: 2, // s para rellenar el medidor completo
  bulletSpeed: 900,
  bulletDamage: 1,
};

export const BOMB = {
  speed: 520,
  radius: 203, // radio de daño (y del dibujo de la explosión): ~75 % del ancho de la pantalla
  damage: 6,
  cooldown: 3, // s entre bombas
  start: 3, // bombas al empezar la partida
  max: 3, // máximo que se puede llevar (HUD: ×3, ×2, ×1)
};

// Ítems que caen durante las misiones. Cada uno suma ITEMS.points (se agregan al final, fuera de la fórmula).
//  - bombas: +1 bomba (hasta BOMB.max)
//  - doble: 1.ª vez dispara por ambas alas; 2.ª vez balas azules y más rápidas + 2 disparos extra por
//    ráfaga (6 → 8); cada doble siguiente suma 1 disparo extra más (hasta ITEMS.maxExtraShots)
//  - vida: +1 vida (hasta MAX_LIVES)
export const ITEMS = {
  points: 200,
  perMission: { bombas: 5, doble: 4, vida: 2 }, // veces que cae cada ítem en cada misión
  size: 46,
  pickRadius: 40,
  speed: 110, // px/s hacia abajo
  wingOffset: 18, // px desde el centro del avión a cada ala
  blueSpeedMul: 1.25, // balas azules: un poco más rápidas
  blueExtraShots: 2, // disparos extra por ráfaga al volverse azul
  maxExtraShots: 6, // tope de disparos extra (ráfagas de hasta 12)
};

// Aviones jugables (sprites 2D renderizados desde los modelos 3D).
// scale: cada imagen se ajusta por su lado más largo, así que el Ala Nocturna (ancha y plana) y el
// Flecha Negra (largo y angosto) se veían chicos. Con scale quedan de un tamaño promedio parecido,
// unos algo más grandes que otros. Solo cambia el dibujo: el área de impacto es igual para todos.
export const PLANES = [
  { id: 'avion-azul', name: 'Avión Azul', desc: 'Equilibrado. El original del escuadrón.', scale: 1 },
  { id: 'halcon-gris', name: 'Halcón Gris', desc: 'Furtivo y ágil.', scale: 1 },
  { id: 'ala-nocturna', name: 'Ala Nocturna', desc: 'Ala volante de gran envergadura.', scale: 1.25 },
  { id: 'flecha-negra', name: 'Flecha Negra', desc: 'Largo y veloz.', scale: 1.2 },
];
export const ROLL_POSES = ['roll_left_30', 'roll_left_15', 'level', 'roll_right_15', 'roll_right_30'];

export const BOOST = {
  duration: 2, // s de impulso hacia delante
  distance: 260, // px que sube el avión
  returnTime: 1.2, // s del regreso suave a su altura
};

export const DIFFICULTY = {
  normal: { scrollSpeed: 90, spawnEvery: 1.8, enemySpeed: 140, enemyFireEvery: 2.6, buildingEvery: 4.5 },
};

// Disparos que aguanta cada enemigo o edificio (aleatorio entre min y max). La bomba los destruye.
export const ENEMY_HP = { min: 2, max: 3 };

// Puntos por destruir cada tipo de objetivo
export const SCORE = {
  air: 100, // naves
  ground: 50, // tanques y unidades terrestres
  water: 70, // barcos
  building: 30, // edificios del entorno
};

// Tipos de objetivo: los terrestres (ground y building) dejan un cráter al ser destruidos
export const TARGET_KINDS = {
  air: { score: SCORE.air, fires: true, crater: false, layer: 'air' },
  ground: { score: SCORE.ground, fires: true, crater: true, layer: 'ground' },
  water: { score: SCORE.water, fires: true, crater: false, layer: 'ground' },
  building: { score: SCORE.building, fires: false, crater: true, layer: 'ground' },
};

export const MISSION_DURATION = 180; // s: reloj interno de cada misión (3 minutos)
export const BOSS_AT = 170; // s: a los 2:50 cambia la música y entra el jefe

export const BOSS = {
  hpMin: 20, // ataques que aguanta el jefe (aleatorio entre min y max)
  hpMax: 25,
  bombDamage: 3, // una bomba cuenta como 3 ataques contra el jefe
  score: 500,
  y: 170, // altura donde se queda combatiendo
  enterTime: 3, // s que tarda en entrar a la pantalla
  fireEvery: 1.3, // s entre ráfagas apuntadas
  volleyEvery: 3.2, // s entre cortinas de disparos rectos
};

export const LIVES = 5; // vidas al empezar
export const MAX_LIVES = 9; // tope con el ítem de vida extra

// Transiciones entre misiones (el tiempo de juego no corre)
export const TRANSITION = { intro: 2.5, clear: 3 };

// Tres mundos, dos misiones cada uno. Un jefe por tipo de mapa.
export const WORLDS = [
  {
    n: 1,
    name: 'Tierra',
    music: 'tierra',
    background: { type: 'tile', tile: 'tierra' },
    air: ['interceptor', 'explorador'],
    ground: ['tanque-media-luna', 'tanque-asedio'],
    water: [],
    buildings: ['edificios', 'central-electrica', 'deposito', 'estacion-antena'],
    decor: ['arboles', 'matorral'],
    boss: { sprite: 'boss-tierra', kind: 'ground', size: 250, name: 'Coloso de núcleo naranja' },
  },
  {
    n: 2,
    name: 'Mar',
    music: 'mar',
    background: { type: 'tile', tile: 'agua' },
    air: ['interceptor', 'explorador'],
    ground: [],
    water: ['patrullera', 'catamaran', 'acorazado'],
    buildings: [],
    decor: [],
    clouds: true,
    boss: { sprite: 'boss-mar', kind: 'water', size: 270, name: 'Acorazado de tres cascos' },
  },
  {
    n: 3,
    name: 'Espacio',
    music: 'espacio',
    background: { type: 'stars' },
    air: ['interceptor', 'explorador', 'jefe-escarabajo'],
    ground: [],
    water: [],
    buildings: [],
    decor: ['asteroides'],
    boss: { sprite: 'boss-espacio', kind: 'air', size: 290, name: 'Nave nodriza magenta' },
  },
];

// Seis misiones en orden: 1-1, 1-2, 2-1, 2-2, 3-1, 3-2. La segunda de cada mundo es más intensa.
export const MISSIONS = WORLDS.flatMap((w) =>
  [1, 2].map((m) => ({
    ...w,
    id: `${w.n}-${m}`,
    world: w.n,
    mission: m,
    duration: MISSION_DURATION,
    bossAt: BOSS_AT,
    intensity: m === 1 ? 1 : 1.3, // multiplica la frecuencia de aparición de enemigos
  })),
);

/**
 * Score final que se guarda: puntos por enemigos destruidos × tiempo total (s) × número de mundo.
 * (Fórmula central: cambiarla aquí cambia el juego, la pantalla final y el ranking.)
 */
export function finalScore({ killPoints, totalTime, world }) {
  return Math.round(killPoints * Math.floor(totalTime) * world);
}

// Amazon Cognito: registro e inicio de sesión para el ranking mundial (región us-east-2).
// Son datos PÚBLICOS por diseño (identifican el grupo de usuarios y la app; no dan acceso a la
// cuenta de AWS). No hay «client secret»: la app es de tipo página web (PKCE).
// domain: dominio de la página de inicio de sesión de Cognito (Branding → Domain). Vacío = login apagado.
export const AUTH = {
  region: 'us-east-2',
  userPoolId: 'us-east-2_EftHLHXh2',
  clientId: '21hts77lpmfnd2b6cklb29gget',
  domain: 'https://us-east-2efthlhxh2.auth.us-east-2.amazoncognito.com', // sin «/» final
  scopes: 'openid email',
};

// Ranking mundial (API Gateway + Lambda + DynamoDB, creado con infra/ranking.yml).
// apiUrl: el valor «ApiUrl» de la pestaña Outputs del stack de CloudFormation, sin «/» final.
// Vacío = solo ranking local (el juego funciona igual). Es PÚBLICO por diseño: la API pide sesión
// de Cognito para guardar y valida todo en el servidor. Al llenarlo, agrega el mismo dominio a
// connect-src en infra/amplify/custom-headers.yml (y en Amplify → Custom headers).
export const RANKING = {
  apiUrl: 'https://hiuqmrok3f.execute-api.us-east-2.amazonaws.com',
};
