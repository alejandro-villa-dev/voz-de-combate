// Configuración central del juego. Los valores son ajustables durante las pruebas.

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
  radius: 90, // provisional: radio de daño
  damage: 6,
  cooldown: 3, // provisional: disponibilidad aún por definir
};

// Aviones jugables (sprites 2D renderizados desde los modelos 3D)
export const PLANES = [
  { id: 'avion-azul', name: 'Avión Azul', desc: 'Equilibrado. El original del escuadrón.' },
  { id: 'halcon-gris', name: 'Halcón Gris', desc: 'Furtivo y ágil.' },
  { id: 'ala-nocturna', name: 'Ala Nocturna', desc: 'Ala volante de gran envergadura.' },
  { id: 'flecha-negra', name: 'Flecha Negra', desc: 'Largo y veloz.' },
];
export const ROLL_POSES = ['roll_left_30', 'roll_left_15', 'level', 'roll_right_15', 'roll_right_30'];

export const BOOST = {
  duration: 2, // s de impulso hacia delante
  distance: 260, // px que sube el avión
  returnTime: 1.2, // s del regreso suave a su altura
};

export const DIFFICULTY = {
  normal: { scrollSpeed: 90, spawnEvery: 1.8, enemySpeed: 140, enemyFireEvery: 2.6, buildingEvery: 4.5 },
  dificil: { scrollSpeed: 120, spawnEvery: 1.1, enemySpeed: 190, enemyFireEvery: 1.7, buildingEvery: 3.5 },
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

export const MISSION_DURATION = 180; // s: cada misión dura 3 minutos

export const LIVES = 3;

// Tramo de prueba (independiente de las seis misiones de campaña)
export const TEST_STAGE = {
  id: 'prueba',
  name: 'Tramo de prueba',
  music: 'tierra',
  tile: 'tierra',
  duration: MISSION_DURATION,
  air: ['interceptor', 'explorador'],
  ground: ['tanque-media-luna', 'tanque-asedio'],
  water: [],
  buildings: ['edificios', 'central-electrica', 'deposito', 'estacion-antena'],
};
