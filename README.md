<p align="center"><img src="assets/icons/icon-192.png" alt="Avión de Voz de Combate" width="88"></p>

<h1 align="center">Voz de Combate</h1>
<p align="center"><strong>Un arcade de vuelo que se pilota con la voz</strong><br>
Hackathon AWS desde Cero 2026 · Código Facilito · Videojuegos · v1.4.1</p>

<p align="center"><a href="https://main.d2o7sezz9dnx0z.amplifyapp.com/"><strong>Jugar en el navegador</strong></a> · <a href="#arquitectura-en-aws">Ver la arquitectura</a> · <a href="docs/AWS.md">Guía técnica</a> · <a href="CHANGELOG.md">Versiones</a></p>

Los Kódex han bloqueado los controles del avión. Di **«derecha»** para cambiar de carril, **«pium»** para disparar y sopla para avanzar. La campaña cruza tierra, mar y espacio en seis misiones.

| Tierra · misión 1-1 | Mar · misión 2-1 | Espacio · misión 3-1 |
| :---: | :---: | :---: |
| ![Avión sobre el terreno en la primera misión](docs/capturas/05-tierra.webp) | ![Vuelo sobre el mar entre nubes y barcos](docs/capturas/07-mar.webp) | ![Vuelo entre asteroides en el espacio](docs/capturas/09-espacio.webp) |

*Capturas de desarrollo. El menú y los indicadores de la versión publicada han cambiado.*

## Cómo se juega

1. **Prepara el micrófono.** Abre el juego en Chrome o Edge y permite el acceso al micrófono. La primera carga incluye el modelo de reconocimiento de voz.
2. **Elige tu avión.** Inicia una partida y sigue la prueba de voz. La barra de la pantalla muestra qué decir y qué entendió el juego.
3. **Supera las misiones.** Esquiva obstáculos, recoge mejoras y derrota al jefe de cada misión. Empiezas con cinco vidas y puedes acumular hasta nueve.

| Di… | Y el avión… |
| --- | --- |
| **«izquierda»** / **«derecha»** | se mueve un carril (hay 9). Tras 1,5 s sin órdenes vuelve solo al centro. |
| **«pium»**, **«disparar»** o **«fuego»** | dispara una ráfaga de 6 tiros en 1 s (las 3 palabras hacen lo mismo). Hay 3 cargas; al gastarlas se recargan en 2 s. |
| **«bomba»** | lanza una bomba recta hacia arriba; su explosión cubre cerca de 3/4 del ancho de la pantalla. Empiezas con 3 (el contador ×3 está sobre tus vidas). |
| **«pushhh»** (un soplido) | se impulsa hacia delante unos 2 s. |

Para pausar, di **«pausa»**. En combate, «para» puede interpretarse como una orden de disparo.

<details>
<summary><strong>Ver los tres jefes y las reglas de puntuación</strong></summary>

| Tierra | Mar | Espacio |
| :---: | :---: | :---: |
| ![Jefe terrestre](docs/capturas/06-jefe-tierra.webp) | ![Jefe naval](docs/capturas/08-jefe-mar.webp) | ![Jefe espacial](docs/capturas/10-jefe-espacio.webp) |

*Capturas de desarrollo.*

- **Campaña de 3 mundos y 6 misiones:** 1-1 y 1-2 Tierra, 2-1 y 2-2 Mar, 3-1 y 3-2 Espacio.
- **El reloj de misión marca tres minutos.** A los **2:50** cambia la música y entra el **jefe** del mundo, que aguanta entre 20 y 25 ataques. Al destruirlo pasas a la siguiente misión.
- **5 vidas.** Cada vida aguanta 3 disparos; el avión se va poniendo rojo con cada impacto.
- **Enemigos:** mueren con 2–3 disparos. Naves 100 pts, barcos 70, tanques 50 y edificios 30. Lo terrestre destruido deja un cráter.
- **Ítems** (por misión caen 5 recargas de bombas, 4 dobles disparos y 2 vidas extra; cada uno suma **200 pts**):
  - <img src="assets/sprites/items/bombas.webp" width="20" alt=""> **Recarga de bombas:** +1 bomba (máximo 3).
  - <img src="assets/sprites/items/doble.webp" width="20" alt=""> **Doble disparo:** la 1.ª vez disparas por ambas alas; la 2.ª, las balas se vuelven azules, un poco más rápidas y cada ráfaga suma **2 disparos** (8 en vez de 6); cada doble siguiente suma **1 disparo más** (hasta 12).
  - <img src="assets/sprites/items/vida.webp" width="20" alt=""> **Vida extra:** +1 vida (máximo 9).
- **Score final** = puntos por enemigos × tiempo total de juego (s) × número de mundo alcanzado + puntos de ítems. Se guardan las **20 mejores**.
- **La puntuación se toma** al pasar cada misión y cada mundo, al terminar el juego y al perder todas las vidas. Si sales desde la pausa, cuenta la última puntuación tomada.
- **4 aviones** a elegir: Avión Azul, Halcón Gris, Ala Nocturna y Flecha Negra.
- Una sola dificultad (la versión 1.2 quitó «Difícil»), micrófono al **130 %** por defecto y volúmenes de **Música** y **Sonido** por separado.
- El ranking muestra el **modo de juego** de cada partida: **Voz**, **Teclado** o **Voz/Teclado**.

</details>

## Del micrófono al avión

El juego combina el reconocimiento del navegador con Vosk, una huella de voz aprendida para cada perfil y un detector de soplidos. Si dos reconocedores oyen la misma palabra, el juego combina sus respuestas para evitar que un solo «pium» consuma dos cargas. El navegador ejecuta la simulación y dibuja la partida en Canvas 2D.

<details>
<summary><strong>Ver la prueba de voz y el recorrido de una orden</strong></summary>

<p align="center"><img width="230" src="docs/capturas/03-prueba-voz.webp" alt="Prueba de desarrollo con cinco órdenes de voz"></p>

La prueba pide repetir las órdenes de movimiento, disparo, bomba e impulso. La captura corresponde al desarrollo del juego.

```mermaid
flowchart LR
  MIC[🎤 Micrófono] --> FILT[Filtro de voz<br>ruido y voces lejanas]
  FILT --> REC[Reconocimiento de voz<br>Web Speech API]
  MIC --> VOSK[Vosk en el navegador<br>lista cerrada de palabras, sin internet]
  MIC --> PRINT[Huella de voz del jugador<br>AudioWorklet + DTW, en el dispositivo]
  MIC --> HISS[Detector de soplido<br>Web Audio]
  REC --> MATCH[Matcher tolerante<br>normaliza, trozos de 3+ letras,<br>alias aprendidos]
  MATCH --> ARB{Árbitro<br>sin duplicados}
  PRINT --> ARB
  VOSK --> ARB
  ARB --> CMD{Órdenes}
  HISS --> CMD
  CMD --> SIM[Simulación<br>paso fijo 120 Hz]
  SIM --> RENDER[Canvas 2D]
  SIM --> HUD[HUD en HTML]
  SIM --> AUDIO[Audio sintetizado<br>Web Audio]
```

- **Voz:** la Web Speech API del navegador convierte la voz en texto con resultados parciales, para reaccionar antes de que termines la frase. Un *matcher* propio normaliza gritos y letras alargadas, acepta variantes y errores de pronunciación, reconoce cada orden por trozos de 3 letras o más, une palabras que el reconocedor parte en dos («de recha» → derecha), elige entre varias transcripciones alternativas la que contiene órdenes, ignora palabras comunes («de», «que», «pues») y no cuenta dos veces la misma palabra. El soplido «pushhh» se detecta analizando el audio en tu propio dispositivo (amplificado y sin supresión de ruido, para que responda en ~0,13 s).
- **Vosk en el navegador:** un reconocedor de voz de código abierto (Apache 2.0) que corre dentro de la página con WebAssembly, en un Worker aparte. Solo escucha una lista cerrada de palabras (las órdenes y algunos «señuelos» como «luego» o «juego»), así que elige la orden más parecida aunque se grite, se alargue o se pronuncie mal («dereeeecha», «bonba»), y no envía audio a ningún servidor. Una palabra provisional cuenta si se mantiene 250 ms. Se descarga una sola vez (~45 MB) y queda en una caché propia del Service Worker que no se borra con las actualizaciones del juego.
- **Huella de voz:** un reconocedor propio que corre en el dispositivo, sin internet. Convierte el micrófono en un espectro de 20 bandas cada 10 ms (AudioWorklet), corta cada palabra por energía y la compara con las muestras del jugador mediante *Dynamic Time Warping*. Decide mientras todavía hablas (~0,2 s) y descarta lo que suena lejos o se parece al ruido de fondo medido al empezar la prueba, como la TV. Si otro reconocedor está funcionando, espera a que termines la palabra (se equivoca menos). Un árbitro junta lo que oyen Vosk, la huella y el reconocedor del navegador para que una misma palabra no cuente dos veces.
- **Diagnóstico del micrófono:** la prueba de voz muestra dos barras («Tu voz» y «Ruido») y mensajes guiados: sin permiso, sin micrófono, micrófono ocupado o desconectado, demasiado ruido, voz muy baja o saturada.
- **Juego:** HTML, CSS y JavaScript puro con módulos ES, sin frameworks. Canvas 2D con simulación de paso fijo, separada del render, la voz, el audio y los datos.
- **Liviano para AWS:** los aviones y el jefe espacial son **modelos 3D renderizados a sprites 2D** con Blender, y todo el arte se sirve en WebP. Todo el material gráfico pesa **≈1 MB**. El reconocedor de voz (~45 MB) se descarga una sola vez por navegador, en la pantalla de carga inicial (antes de la prueba de voz, para que nada espere). La música y los efectos se **sintetizan en tiempo real**, así que no se descarga ningún archivo de audio. Un Service Worker guarda el juego en caché.

</details>

## Arquitectura en AWS

**¿Qué ocurre al decir «pium»?** El navegador responde durante la partida sin enviar cada orden al servidor del ranking. AWS interviene para entregar el juego, iniciar sesión y gestionar los resultados compartidos.

![Arquitectura de Voz de Combate. Amplify distribuye el juego, Cognito identifica al jugador y API Gateway conecta el navegador con Lambda y DynamoDB.](docs/arquitectura/arquitectura-aws.png)

[Decisiones de arquitectura y recorrido de una partida](docs/AWS.md) · [Plantilla de la pila vdc-ranking](infra/ranking.yml) · [Iconos oficiales de AWS](https://aws.amazon.com/architecture/icons/)

| Decisión | Motivo |
| --- | --- |
| Amplify Hosting y CloudFront | Entregar el juego mediante HTTPS y distribuir sus recursos sin administrar un servidor web. |
| Cognito | Delegar el registro y la contraseña. En la clasificación aparece el alias del piloto. |
| API Gateway y Lambda | Permitir la lectura pública, exigir sesión para competir y recalcular el resultado en el servidor. |
| DynamoDB | Consultar el top 20 y asociar cada partida a una cuenta mediante su identificador. |
| CloudFormation, IAM y CloudWatch | Definir la infraestructura del ranking en un archivo, limitar permisos y conservar registros de ejecución durante siete días. |

## De la partida al ranking

| 1 · Elegir perfil | 2 · Jugar | 3 · Consultar resultados |
| --- | --- | --- |
| Hasta tres perfiles locales pueden entrenar su voz. El Jugador 1 puede iniciar sesión en Cognito. | El modo individual autenticado abre una partida en el servidor. Los invitados y las partidas con varios perfiles compiten en local. | Di «mundial» o «local» en Mejores puntuaciones. Gana el puntaje más alto. En caso de empate se prioriza el menor tiempo. |

**Para probar el ranking mundial**, inicia sesión antes de despegar, selecciona un solo jugador y termina con la misma cuenta. El servidor comprueba el tiempo y los datos de la partida. El resultado se muestra en el top 20 si alcanza una de esas posiciones.

Cada cuenta puede abrir hasta 40 partidas mundiales por hora. Si alcanza ese límite, vence la sesión o falla la conexión, se puede seguir jugando en local.

<details>
<summary><strong>Perfiles, invitados y comandos de los menús</strong></summary>

### Los menús también se manejan con la voz (versión 1.2)

Tras activar el micrófono, todo se maneja con la voz. Una barra abajo de cada pantalla dice qué decir y muestra lo que entendió el juego.

| Pantalla | Di… |
| --- | --- |
| Menú | **«jugar»** (también «ugar», «juar», «uar», «juego nuevo»), **«puntuaciones»** («mejores puntuaciones», «top»), **«ajustes»** («configuración»), **«iniciar sesión»**, **«registrarme»**, **«cerrar sesión»** |
| Jugadores | **«jugador uno»** (dos, tres), **«dos jugadores»**, **«volver»** |
| Aviones | **«izquierda»** / **«derecha»** para mirar, **«elegir»** para despegar |
| Ajustes | **«borrar usuario uno»** (dos, tres) y luego **«sí»** o **«no»** |
| Todas | **«volver»**, «atrás», «retroceder», «vuelve atrás» |
| Partida | **«pausa»**, «pausar», «detente», «stop» o «alto» |
| Pausa | **«continuar»**, **«repetir prueba de voz»**, **«salir»** |
| Resultados | **«otra vez»**, **«guardar»**, **«puntuaciones»**, **«salir»** |
| Aviso de privacidad | **«aceptar»** o **«rechazar»** |

En combate, **«para»** y **«parar»** disparan y no pausan: el reconocedor suele escribir «para» cuando alguien dice «dispara», y una pausa en plena ráfaga sería peor que un disparo de más.

### Hasta 3 jugadores, cada uno con su voz

- Al pulsar **Juego nuevo** el juego pregunta **¿Cuántos jugadores?** (1, 2 o 3). Cada jugador tiene su **nombre** editable y su **huella de voz**.
- **La primera vez**, la prueba de voz pide decir cada orden **3 veces** (izquierda, derecha, pium, disparar, fuego y bomba, y un soplido) y aprende cómo suena **esa** persona. Cada palabra aprobada se confirma con un aviso grande en verde y un sonido.
- **Las siguientes veces** basta con decir cada orden **una vez**: el juego reconoce al jugador y carga su voz.
- Con almacenamiento local habilitado, el navegador conserva los perfiles y las características acústicas aprendidas. Las grabaciones de entrenamiento no forman parte del ranking.
- Cada jugador puede **repetir la prueba de voz** cuando quiera, desde la lista de jugadores, desde la pausa o desde la propia prueba.
- En **Ajustes** se elige la **sensibilidad del micrófono** (50–200 %), el **filtro de ruido** (TV, voces lejanas) y se pueden **borrar las voces guardadas**.

### Invitados, cuenta y ranking mundial (versión 1.4)

- **Sin sesión**, los jugadores 1, 2 y 3 son **invitados**: juegan igual y sus puntuaciones van al **ranking local** (este navegador).
- **Con sesión de Cognito**, el **Jugador 1** toma el **nickname** de la cuenta (no se edita en el juego mientras dure la sesión) y se marca con 🔒. Los jugadores 2 y 3 siguen como invitados con su nombre. Las huellas de voz no se tocan.
- **Al cerrar sesión** vuelve a verse el nombre local original del Jugador 1: el nickname solo se muestra encima, nunca lo reemplaza.
- **Ranking mundial:** solo entran las partidas **individuales** (1 jugador configurado) del **Jugador 1 con sesión**, con la misma cuenta al empezar y al terminar, y con la puntuación validada por el servidor. Las partidas de 2 o 3 jugadores van solo al ranking local.
- El juego **avisa antes de despegar** (en «Elige tu avión») y en los resultados si la partida solo cuenta para el ranking local.
- Si la sesión vence o AWS no responde, la partida termina igual y el resultado se conserva en el ranking local.
- **«Mejores puntuaciones»** tiene dos pestañas: **🌎 Mundial** (consulta pública) y **🏠 Local**. Por voz: «mundial» o «local». Top 20, con desempate por menor tiempo, y el modo de juego (Voz, Teclado o Voz/Teclado). En el ranking nunca aparece el correo: solo el nickname.

</details>

<details>
<summary><strong>Despliegue, autenticación y validación del ranking</strong></summary>

### Despliegue en AWS Amplify Hosting

- **Qué se publica:** [tools/build-deploy.mjs](tools/build-deploy.mjs) arma un zip solo con lo que el juego sirve: HTML, CSS, JS, imágenes, el reconocedor de voz y páginas legales. Nunca incluye herramientas, documentos ni configuración.
- **Cómo se sube:** con un despliegue manual de Amplify. Desde la consola (Amplify → app → rama `main` → **Deploy updates** → arrastrar el zip) o desde la terminal (`create-deployment` → subida del zip → `start-deployment`). No se conecta el repositorio de GitHub: el repositorio es público para revisarlo y el juego solo se publica en AWS.
- **Configuración aplicada:** está en [infra/amplify/](infra/amplify/).
  - **Cabeceras de seguridad:**
    - CSP estricta: solo scripts del propio juego, sin código incrustado ni de otros dominios y sin `eval` (solo se permite WebAssembly, que usa Vosk);
    - HTTPS obligatorio (HSTS);
    - prohibido incrustar el juego en otras páginas;
    - micrófono permitido solo para el propio juego;
    - caché controlada.
  - **Regla 404:** toda dirección inexistente lleva a [404.html](404.html).
- **Bloqueo de dominio:** el juego arranca solo en su dirección oficial de Amplify y en localhost. Una copia en GitHub Pages, en otro Amplify o en CloudFront no arranca.

```bash
node tools/build-deploy.mjs                       # .deploy/voz-de-combate.zip
aws amplify create-deployment --app-id <app> --branch-name main     # devuelve jobId y zipUploadUrl
curl -X PUT -H "Content-Type: application/zip" --data-binary @.deploy/voz-de-combate.zip "<zipUploadUrl>"
aws amplify start-deployment --app-id <app> --branch-name main --job-id <jobId>
```

### Seguridad de las entradas

- **Nombres de jugador y del ranking:** solo letras (con acentos y ñ), números, espacio, guion y guion bajo, hasta 12 caracteres. Cualquier otro símbolo (`<`, `"`, `;`…) se elimina, también en nombres guardados que alguien edite a mano ([src/voice/voice-profiles.js](src/voice/voice-profiles.js), [src/data/scores-store.js](src/data/scores-store.js)).
- **Sin inyección de código (XSS):** todo texto del jugador se pinta como texto (`textContent`), nunca como HTML. La CSP solo permite el código del propio juego.
- **Sin inyección SQL:** el juego no usa bases de datos SQL. El ranking en línea usaría DynamoDB con valores separados de la consulta.
- **CORS y CSP.** La API admite el origen de Amplify y http://localhost:8080 para desarrollo. La directiva `connect-src` permite al juego conectarse a Cognito y a la API. Las rutas de escritura requieren un token válido.
- **Sin secretos en el repositorio:** [tools/check-secrets.mjs](tools/check-secrets.mjs) se ejecuta antes de cada commit. Los identificadores de Cognito y la URL de la API son públicos por diseño; no se usan claves de acceso de AWS en el código.

### Cuentas con Amazon Cognito

- **Cómo se entra:** el juego abre la página de inicio de sesión de Cognito (flujo de código con PKCE). La contraseña se escribe solo en Cognito; el juego nunca la ve ([src/auth/cognito-auth.js](src/auth/cognito-auth.js), sin librerías externas).
- **Sesión:** los tokens se guardan solo en la memoria de la pestaña, nunca en el almacenamiento del navegador ni en pantalla.
- **Cliente público, sin secreto:** el identificador del grupo de usuarios y del cliente son públicos por diseño; el cliente de Cognito no tiene clave secreta.
- **Direcciones permitidas:** Cognito solo devuelve al jugador (al entrar y al cerrar sesión) a la dirección oficial de Amplify y, durante el desarrollo, a `http://localhost:8080/`.
- **Por voz:** en el menú, en el ranking y en los resultados se dice «registrarme», «iniciar sesión» o «cerrar sesión».
- **Qué se usa de la cuenta:** solo el identificador único (`sub`) y el **nickname** (atributo obligatorio al registrarse). El `sub` es la identidad del jugador, porque los nicknames pueden repetirse. El correo nunca se muestra ni se guarda en el ranking.

### Seguridad del ranking

El juego corre en el navegador, así que **ningún dato que llegue desde ahí se da por bueno**: el score podría editarse en el almacenamiento del navegador, con las herramientas de desarrollo o con una petición inventada.

- **El score no se envía:** se recalcula desde sus partes (puntos por enemigos, tiempo, misión e ítems) con la fórmula oficial ([src/data/score-rules.js](src/data/score-rules.js)).
- **Cada parte tiene un límite real del juego:**
  - puntos de enemigos en múltiplos de 10 y como mucho ~220 por segundo, más 500 por jefe;
  - ítems de 200, como mucho 13 por misión;
  - cada misión dura al menos 2:50, así que no se llega al mundo 3 en un minuto;
  - una misión no dura más de 15 minutos.

  Lo imposible se rechaza.
- **Ranking local:** cada puntuación lleva un sello calculado con sus datos; si se edita a mano o se agrega una inventada, deja de mostrarse.
- **Sin atajos en producción:** los parámetros de prueba (`?demo` juega solo, `?mision=` salta misiones, `?jefe`, `?debug`) solo funcionan en localhost. El estado de la partida no queda expuesto en la consola.
- **En AWS (ranking en línea):** las mismas reglas corren en la **Lambda**, donde el jugador no tiene acceso.
  - Solo pueden guardar puntuaciones los jugadores con sesión de **Cognito**. API Gateway comprueba el token (firma, emisor, vigencia y cliente) antes de llamar a la Lambda.
  - Cada partida se abre en el servidor a nombre del `sub` de quien la abre, y su puntuación se acepta **una sola vez**, solo de esa misma cuenta y solo si el tiempo real transcurrido cuadra con el tiempo declarado.
  - **El nombre lo pone el servidor:** el nickname sale del token verificado o, si el token no lo trae (el token de acceso no lo incluye), se pide a Cognito con `ListUsers` (permiso de solo lectura, limitado al grupo de usuarios del juego). El nombre que mande el navegador se ignora.
  - **Límite por cuenta:** cada cuenta puede abrir como máximo 40 partidas del ranking mundial por hora (contador en DynamoDB que se borra solo). Sin sesión, API Gateway rechaza antes de llegar a la Lambda y aplica el límite general de 5 peticiones por segundo (picos de 10). La Lambda corre como máximo 5 veces a la vez y guarda el ranking público 10 s en memoria.
  - **Solo partidas individuales:** el servidor rechaza partidas declaradas con 2 o 3 jugadores o de otro jugador que no sea el 1. Es lo que declara el juego: la sesión prueba quién es la cuenta, **no** garantiza que esa persona jugó sola frente a la pantalla.
  - **API Gateway** limita la cantidad de peticiones.
  - **DynamoDB** solo lo escribe la Lambda.
- **Página 404:** cualquier dirección que no existe (`/login`, `/admin`…) muestra [404.html](404.html), sin repetir lo que se escribió.

**El juego solo se ejecuta en localhost y en su alojamiento oficial en AWS.** Este repositorio es público para revisar el código, pero GitHub Pages está desactivado y el juego no arranca en otros dominios ([src/host-guard.js](src/host-guard.js)).

</details>

## Ejecutar en local

Requisitos: **Node.js 20.19.1 (versión probada)** y un navegador moderno (mejor **Google Chrome**). No hay dependencias que instalar.

```bash
node tools/get-vosk.mjs     # una vez: baja Vosk y el modelo en español a assets/voz/ (no están en git)
node tools/serve.mjs        # abre http://localhost:8080
```

En otra terminal, ejecuta `node --experimental-default-type=module --test tests/` para comprobar las reglas y los componentes del juego. La versión 1.4.1 incluye 121 pruebas.

`get-vosk.mjs` comprueba la huella SHA-256 de cada descarga y adapta el motor para que funcione con la política de seguridad del juego (sin `eval`).

- Pulsa **Juego nuevo**, elige cuántos jugadores son, pulsa **Jugar** junto a tu nombre, elige avión, permite el micrófono y supera la prueba de voz.
- **Teclado de prueba** (sin voz): ← → mover · Espacio pium · B bomba · ↑ pushhh · Esc pausa.
- **Android:** conecta el teléfono por USB, ejecuta `adb reverse tcp:8080 tcp:8080` y abre `http://localhost:8080` en Chrome del teléfono.
- **¿No te reconoce?** Abre `http://localhost:8080/diagnostico-voz.html`: muestra el nivel del micrófono, lo que oye el reconocedor y la orden detectada.
- Parámetros de prueba (solo en localhost): `?debug` (texto oído; en localhost, la consola del servidor muestra lo que oye y hace el juego), `?demo` (juega solo), `?mision=2-1`, `?jefe`.

## Estructura

```
index.html                 menú, ajustes, top 20, partida y resultados (marco 9:16)
src/main.js                orquesta pantallas, voz, simulación, render, HUD y audio
src/config.js              valores del juego: carriles, armas, mundos, misiones, jefes, score
src/game/                  simulación (paso fijo), render en Canvas y carga de imágenes
src/voice/                 reconocimiento, matcher tolerante, filtro de voz, huella de voz (kws-*),
                           perfiles de jugador, detector de soplido, prueba de voz
src/audio/                 motor de audio, efectos y música sintetizados
src/hud/  src/data/        HUD en HTML, reglas del score, ranking local y cliente del ranking mundial
src/auth/                  inicio de sesión con Cognito (PKCE, sin librerías)
legal/                     privacidad y micrófono, términos, cookies y almacenamiento
tools/                     servidor local, paquete de despliegue, render de sprites en Blender, conversión a WebP
infra/amplify/             cabeceras de seguridad y regla 404 de AWS Amplify Hosting
infra/ranking.yml          ranking mundial en CloudFormation (DynamoDB, Lambda, IAM, API Gateway, Logs)
assets/                    sprites WebP que usa el juego · originales PNG en enemigos/, entorno/, HUD/, naves heroe/
tests/                     pruebas de la simulación, el matcher, la huella de voz, los jugadores,
                           el diagnóstico del micrófono, el bloqueo de dominio, la cuenta y el ranking
                           mundial (incluida la Lambda, extraída del propio infra/ranking.yml)
```

## Privacidad

El ranking mundial muestra el alias, los puntos, el tiempo, el avión, la misión, el modo y la fecha. Cognito gestiona la cuenta. El identificador interno permite vincular el resultado con el jugador sin publicar su correo.

- El micrófono se usa **solo durante la partida** y la voz **no se graba ni se guarda**. Vosk y la huella de voz funcionan siempre en tu dispositivo; el reconocimiento de Chrome, que se usa como apoyo, puede procesarse en servidores de Google.
- La **huella de voz** de cada jugador son números que describen cómo suenan sus órdenes. Se conservan en el dispositivo y se pueden borrar desde Ajustes.
- El aviso de almacenamiento permite elegir si el navegador conserva puntuaciones, volúmenes y perfiles de voz entre sesiones. Los resultados enviados al ranking mundial se almacenan por separado en AWS.
- **El repositorio no contiene credenciales, claves ni tokens** de AWS ni de ningún servicio.

## Recursos y autoría

Proyecto independiente de un participante del hackathon. Código Facilito y AWS son los organizadores del evento.

- Código, diseño del juego, música y efectos sintetizados: creados durante la hackathon (11–14 de diciembre de 2026).
- Reconocimiento de voz en el navegador: [Vosk](https://alphacephei.com/vosk/) y su modelo pequeño en español (Alpha Cephei, Apache 2.0) con [vosk-browser](https://github.com/ccoreilly/vosk-browser) (Apache 2.0). Se descargan con `tools/get-vosk.mjs`; no se copian en este repositorio.
- Imágenes y modelos 3D: generados con herramientas de IA durante el evento y adaptados al juego (render cenital en Blender y conversión a WebP). Los aviones, enemigos y escenarios son ficticios.
- Documentación del proyecto: [docs/](docs/).

---

<p align="center">Hecho con 🎤 para la Hackathon AWS desde Cero de Código Facilito</p>
