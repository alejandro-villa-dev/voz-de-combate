<p align="center">
  <img src="assets/icons/icon-192.png" alt="Icono de Voz de Combate" width="120">
</p>

<h1 align="center">Voz de Combate</h1>

<p align="center">
  <b>Shooter arcade vertical que se juega con la voz.</b><br>
  Proyecto para la <b>Hackathon AWS desde Cero</b> de <b>Código Facilito</b> · Categoría <b>Videojuegos</b> · Diciembre 2026
</p>

<p align="center">
  🎮 <b>Juega en:</b> <i>enlace de AWS pendiente de publicación</i>
</p>

> Proyecto independiente de un participante de la hackathon. No es un producto oficial de Código Facilito ni de Amazon Web Services.

---

## La historia

Una raza extraterrestre, los **Kódex**, llegó a la Tierra con un solo objetivo: **dominar toda la programación del planeta**. Sus naves bloquean las señales y nadie puede escribir una línea de código sin su permiso.

**Código Facilito** envía a su mejor piloto en una misión desesperada. Los controles del avión fueron hackeados y solo responden a una cosa: **tu voz**.

Cruza la **Tierra**, el **Mar** y el **Espacio**, derrota a los tres jefes de la invasión y libera el código del mundo.

**¿Podrás detener la amenaza… o tu voz no será suficiente?**

## El reto

Jugar un arcade de acción **sin usar las manos durante la partida**. La voz no es un extra: es la mecánica principal.

| Di… | Y el avión… |
| --- | --- |
| **«izquierda»** / **«derecha»** | se mueve un carril (hay 9). Tras 1,5 s sin órdenes vuelve solo al centro. |
| **«pium»** | dispara una ráfaga de 6 tiros en 1 s. Hay 3 cargas; al gastarlas se recargan en 2 s. |
| **«bomba»** | lanza una bomba recta hacia arriba. Empiezas con 3 (el contador ×3 está sobre tus vidas). |
| **«pushhh»** (un soplido) | se impulsa hacia delante unos 2 s. |

No hace falta pronunciar perfecto: basta con que se entiendan **al menos 3 letras** de la orden. El juego acepta **«pim»** o **«ium»** como «pium», **«omba»** o **«BOMMMBA»** gritado como «bomba», **«ushhh»** o **«fushh»** como «pushhh», y **«recha»** o **«isquierda»** para moverse. Antes de jugar hace una **prueba de voz** que aprende tu forma de decir cada orden.

## Capturas

| Menú | Elige tu avión | Prueba de voz |
| :---: | :---: | :---: |
| ![Menú principal](docs/capturas/01-menu.webp) | ![Selección de avión](docs/capturas/02-aviones.webp) | ![Prueba de voz](docs/capturas/03-prueba-voz.webp) |

| Historia | Mundo 1: Tierra | Jefe de Tierra |
| :---: | :---: | :---: |
| ![Historia](docs/capturas/04-historia.webp) | ![Misión 1-1 en Tierra](docs/capturas/05-tierra.webp) | ![Jefe de Tierra](docs/capturas/06-jefe-tierra.webp) |

| Mundo 2: Mar | Jefe del Mar | Mundo 3: Espacio |
| :---: | :---: | :---: |
| ![Misión 2-1 en el Mar](docs/capturas/07-mar.webp) | ![Jefe del Mar](docs/capturas/08-jefe-mar.webp) | ![Misión 3-1 en el Espacio](docs/capturas/09-espacio.webp) |

| Jefe del Espacio | ¡Felicidades! |
| :---: | :---: |
| ![Jefe del Espacio](docs/capturas/10-jefe-espacio.webp) | ![Pantalla final](docs/capturas/11-felicidades.webp) |

## Cómo se juega

- **Campaña de 3 mundos y 6 misiones:** 1-1 y 1-2 Tierra, 2-1 y 2-2 Mar, 3-1 y 3-2 Espacio.
- **Cada misión dura 3 minutos.** A los **2:50** cambia la música y entra el **jefe** del mundo, que aguanta entre 20 y 25 ataques. Al destruirlo pasas a la siguiente misión.
- **3 vidas.** Cada vida aguanta 3 disparos; el avión se va poniendo rojo con cada impacto.
- **Enemigos:** mueren con 2–3 disparos. Naves 100 pts, barcos 70, tanques 50 y edificios 30. Lo terrestre destruido deja un cráter.
- **Ítems** (cada uno aparece al menos 2 veces por misión y suma **200 pts**):
  - <img src="assets/sprites/items/bombas.webp" width="20" alt=""> **Recarga de bombas:** +1 bomba (máximo 3).
  - <img src="assets/sprites/items/doble.webp" width="20" alt=""> **Doble disparo:** la 1.ª vez disparas por ambas alas; la 2.ª, las balas se vuelven azules y un poco más rápidas. Después ya no cambia nada.
- **Score final** = puntos por enemigos × tiempo total de juego (s) × número de mundo alcanzado + puntos de ítems. Se guardan las **20 mejores**.
- **La puntuación se toma** al pasar cada misión y cada mundo, al terminar el juego y al perder las 3 vidas. Si sales desde la pausa, cuenta la última puntuación tomada.
- **4 aviones** a elegir: Avión Azul, Halcón Gris, Ala Nocturna y Flecha Negra.
- Dificultad **Normal** o **Difícil**, y volúmenes de **Música** y **Sonido** por separado.

## Cómo funciona

```mermaid
flowchart LR
  MIC[🎤 Micrófono] --> REC[Reconocimiento de voz<br>Web Speech API]
  MIC --> HISS[Detector de soplido<br>Web Audio]
  REC --> MATCH[Matcher tolerante<br>normaliza, distancia de edición,<br>alias aprendidos]
  MATCH --> CMD{Órdenes}
  HISS --> CMD
  CMD --> SIM[Simulación<br>paso fijo 120 Hz]
  SIM --> RENDER[Canvas 2D]
  SIM --> HUD[HUD en HTML]
  SIM --> AUDIO[Audio sintetizado<br>Web Audio]
```

- **Voz:** la Web Speech API del navegador convierte la voz en texto con resultados parciales, para reaccionar antes de que termines la frase. Un *matcher* propio normaliza gritos y letras alargadas, acepta variantes y errores de pronunciación, reconoce cada orden por trozos de 3 letras o más, une palabras que el reconocedor parte en dos («de recha» → derecha), elige entre varias transcripciones alternativas la que contiene órdenes, ignora palabras comunes («de», «que», «pues») y no cuenta dos veces la misma palabra. El soplido «pushhh» se detecta analizando el audio en tu propio dispositivo (amplificado y sin supresión de ruido, para que responda en ~0,13 s).
- **Juego:** HTML, CSS y JavaScript puro con módulos ES, sin frameworks. Canvas 2D con simulación de paso fijo, separada del render, la voz, el audio y los datos.
- **Liviano:** los aviones y el jefe espacial son **modelos 3D renderizados a sprites 2D** con Blender, y todo el arte se sirve en WebP. Todo el material gráfico pesa **≈1 MB**. La música y los efectos se **sintetizan en tiempo real**, así que no se descarga ningún archivo de audio. Un Service Worker guarda el juego en caché.

### Uso de AWS

| Servicio | Para qué | Estado |
| --- | --- | --- |
| **AWS Amplify Hosting** | Publicar el juego por HTTPS (necesario para el micrófono) | Pendiente |
| **Amazon Cognito** | Cuentas de jugador para el ranking en línea | Pendiente |
| **Amazon API Gateway + AWS Lambda** | API del ranking con validación en el servidor | Pendiente |
| **Amazon DynamoDB** | Guardar las puntuaciones | Pendiente |

Mientras tanto, las puntuaciones se guardan en el navegador mediante un adaptador con la misma interfaz que usará la API de AWS ([src/data/scores-store.js](src/data/scores-store.js)).

**El juego solo se ejecuta en localhost y en su alojamiento oficial en AWS.** Este repositorio es público para revisar el código, pero GitHub Pages está desactivado y el juego no arranca en otros dominios ([src/host-guard.js](src/host-guard.js)).

## Ejecutar en local

Requisitos: **Node.js 18+** y **Google Chrome**. No hay dependencias que instalar.

```bash
node tools/serve.mjs        # abre http://localhost:8080 en Chrome
node --test tests/          # 25 pruebas automáticas
```

- Pulsa **Juego nuevo**, elige avión, permite el micrófono y supera la prueba de voz.
- **Teclado de prueba** (sin voz): ← → mover · Espacio pium · B bomba · ↑ pushhh · Esc pausa.
- **Android:** conecta el teléfono por USB, ejecuta `adb reverse tcp:8080 tcp:8080` y abre `http://localhost:8080` en Chrome del teléfono.
- **¿No te reconoce?** Abre `http://localhost:8080/diagnostico-voz.html`: muestra el nivel del micrófono, lo que oye el reconocedor y la orden detectada.
- Parámetros de prueba: `?debug` (carriles y texto oído), `?demo` (juega solo), `?mision=2-1`, `?jefe`.

## Estructura

```
index.html                 menú, ajustes, top 20, partida y resultados (marco 9:16)
src/main.js                orquesta pantallas, voz, simulación, render, HUD y audio
src/config.js              valores del juego: carriles, armas, mundos, misiones, jefes, score
src/game/                  simulación (paso fijo), render en Canvas y carga de imágenes
src/voice/                 reconocimiento, matcher tolerante, detector de soplido, prueba de voz
src/audio/                 motor de audio, efectos y música sintetizados
src/hud/  src/data/        HUD en HTML y adaptador de puntuaciones
legal/                     privacidad y micrófono, términos, cookies y almacenamiento
tools/                     servidor local, render de sprites en Blender, conversión a WebP
assets/                    sprites WebP que usa el juego · originales PNG en enemigos/, entorno/, HUD/, naves heroe/
tests/                     pruebas de la simulación, el matcher de voz y el bloqueo de dominio
```

## Privacidad

- El micrófono se usa **solo durante la partida** y la voz **no se graba ni se guarda**. En Chrome, el reconocimiento puede procesarse en servidores de Google.
- **Sin cookies**, sin publicidad y sin analítica. Un aviso permite **Aceptar** o **Rechazar** guardar puntuaciones, volúmenes y voz aprendida en el navegador; si rechazas, el juego funciona igual y no queda nada guardado. Detalles en [legal/](legal/).
- **El repositorio no contiene credenciales, claves ni tokens** de AWS ni de ningún servicio.

## Recursos y autoría

- Código, diseño del juego, música y efectos sintetizados: creados durante la hackathon (11–14 de diciembre de 2026).
- Imágenes y modelos 3D: generados con herramientas de IA durante el evento y adaptados al juego (render cenital en Blender y conversión a WebP). Los aviones, enemigos y escenarios son ficticios.
- Documentación del proyecto: [docs/](docs/).

---

<p align="center">Hecho con 🎤 para la Hackathon AWS desde Cero de Código Facilito</p>
