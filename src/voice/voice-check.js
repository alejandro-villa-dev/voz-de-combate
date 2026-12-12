// Prueba de voz antes de jugar: el jugador dice cada orden y el juego confirma que la entiende.
// Si el reconocedor oye otra palabra y el jugador la repite igual dos veces, se aprende como
// alias personal (acento, pronunciación). Al completar todas, se habilita la partida.

import { CommandMatcher, normalize } from './command-matcher.js';
import { loadPersonalAliases, savePersonalAliases } from './voice-input.js';

export const CHECK_STEPS = [
  { cmd: 'left', word: 'izquierda', hint: 'Di «izquierda»' },
  { cmd: 'right', word: 'derecha', hint: 'Di «derecha»' },
  { cmd: 'fire', word: 'pium', hint: 'Di «pium pium», «piu» o «fuego»' },
  { cmd: 'bomb', word: 'bomba', hint: 'Di «bomba»' },
  { cmd: 'boost', word: 'pushhh', hint: 'Sopla «pushhh» (un siseo largo)' },
];

/**
 * @param {HTMLElement} root contenedor con los elementos [data-check=...]
 * @param {{ micLevel: () => number, reloadAliases: () => void }} voice
 * @param {() => void} onPassed se llama cuando todas las órdenes fueron reconocidas
 */
export function createVoiceCheck(root, voice, onPassed) {
  const list = root.querySelector('[data-check="list"]');
  const prompt = root.querySelector('[data-check="prompt"]');
  const heard = root.querySelector('[data-check="heard"]');
  const meter = root.querySelector('[data-check="meter"]');
  let stepIdx = 0;
  let lastUnknown = null;
  let quietUntil = 0; // tras acertar, no se pisa el mensaje de ✔ con el texto final
  let running = false;
  let raf = 0;
  let matcher = new CommandMatcher(loadPersonalAliases());

  function render() {
    list.textContent = '';
    CHECK_STEPS.forEach((s, i) => {
      const li = document.createElement('li');
      li.textContent = s.word.toUpperCase();
      li.className = i < stepIdx ? 'is-done' : i === stepIdx ? 'is-current' : '';
      list.append(li);
    });
    prompt.textContent = stepIdx < CHECK_STEPS.length ? CHECK_STEPS[stepIdx].hint : '¡Voz lista! Despegando…';
  }

  function meterLoop() {
    meter.style.width = `${Math.min(100, voice.micLevel() * 700)}%`;
    if (running) raf = requestAnimationFrame(meterLoop);
  }

  function advance(note) {
    stepIdx++;
    lastUnknown = null;
    quietUntil = performance.now() + 900;
    heard.textContent = note;
    render();
    if (stepIdx >= CHECK_STEPS.length) {
      running = false;
      setTimeout(onPassed, 900);
    }
  }

  return {
    start() {
      stepIdx = 0;
      lastUnknown = null;
      running = true;
      matcher = new CommandMatcher(loadPersonalAliases());
      heard.textContent = 'Escuchando…';
      render();
      cancelAnimationFrame(raf);
      meterLoop();
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    isRunning: () => running,

    /** Orden reconocida por el reconocedor o el detector de siseo. */
    onCommand(cmd, source) {
      if (!running || performance.now() < quietUntil) return;
      const step = CHECK_STEPS[stepIdx];
      // El detector de soplido solo cuenta en su paso: así no tapa lo que se está diciendo
      if (source === 'hiss' && step.cmd !== 'boost') return;
      if (!CHECK_STEPS.some((s) => s.cmd === cmd)) return; // «despegar» no es parte de la prueba
      if (cmd === step.cmd) {
        if (source === 'voice') voice.calibrateVoice(); // así suena tu voz: lo lejano se ignora
        advance(`✔ ¡Entendido: ${step.word}!`);
      }
      else heard.textContent = `Eso sonó a «${CHECK_STEPS.find((s) => s.cmd === cmd)?.word}». ${step.hint}.`;
    },

    /** Texto oído: si no es ninguna orden y se repite igual, se aprende como alias. */
    onTranscript(text, isFinal) {
      if (!running || performance.now() < quietUntil) return;
      heard.textContent = `Oí: «${text.trim()}»`;
      const step = CHECK_STEPS[stepIdx];
      if (!isFinal || step.cmd === 'boost') return;
      const said = normalize(text);
      if (!said || said.split(' ').length > 2 || said.length < 2) return; // solo palabras sueltas
      if (matcher.matchText(said).length) return; // ya es una orden: lo atiende onCommand
      if (lastUnknown === said) {
        const aliases = loadPersonalAliases();
        aliases[step.cmd] = [...new Set([...(aliases[step.cmd] ?? []), said])];
        savePersonalAliases(aliases);
        voice.reloadAliases();
        matcher = new CommandMatcher(aliases);
        advance(`✔ Aprendí tu forma de decir «${step.word}»: «${said}»`);
      } else {
        lastUnknown = said;
        heard.textContent = `Oí «${said}». Si así lo dices, repítelo igual para aprenderlo.`;
      }
    },
  };
}
