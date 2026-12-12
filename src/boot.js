// Arranque: verifica el dominio antes de cargar el juego (solo localhost y AWS).
import { blockIfNotAllowed } from './host-guard.js';

if (!blockIfNotAllowed()) import('./main.js');
