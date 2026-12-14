<p align="center"><img src="assets/icons/icon-192.png" width="96" alt="Avión de Voz de Combate"></p>

<h1 align="center">Voz de Combate</h1>

<p align="center"><strong>Un arcade de vuelo en el que tu voz es el control</strong><br>
Hackathon AWS desde Cero 2026 · Código Facilito · Videojuegos · v1.4.1</p>

<p align="center"><strong><a href="https://main.d2o7sezz9dnx0z.amplifyapp.com/">Jugar en el navegador</a></strong> · <a href="#cómo-se-juega">Controles</a> · <a href="#capturas">Capturas</a> · <a href="#arquitectura-en-aws">Arquitectura AWS</a> · <a href="docs/AWS.md">Guía técnica</a></p>

Elige uno de cuatro aviones y cruza **seis misiones en tres mundos**. Di «derecha» para esquivar, «pium» para disparar y sopla para ganar impulso. Puedes jugar como invitado o iniciar sesión para competir en el ranking mundial.

> **Primera partida.** Abre el juego en Chrome o Edge, permite el acceso al micrófono y espera a que cargue el modelo de voz. Di «jugar» y sigue las indicaciones de la barra inferior.

## La historia

Una raza extraterrestre, los **Kódex**, llegó a la Tierra con un solo objetivo: **dominar toda la programación del planeta**. Sus naves bloquean las señales y nadie puede escribir una línea de código sin su permiso.

**Código Facilito** envía a su mejor piloto en una misión desesperada. Los controles del avión fueron hackeados y solo responden a una cosa: **tu voz**.

Cruza la **Tierra**, el **Mar** y el **Espacio**, derrota a los tres jefes de la invasión y libera el código del mundo.

**¿Podrás detener la amenaza… o tu voz no será suficiente?**

## El reto

¿Cómo esquivar y disparar a tiempo cuando hay que pronunciar cada orden? El avión vuelve al centro por sí solo y cada «pium» inicia una ráfaga. Así puedes preparar la siguiente maniobra mientras el avión sigue disparando.

## Cómo se juega

**Elige tu avión** entre el Avión Azul, el Halcón Gris, el Ala Nocturna y la Flecha Negra.
El modo de juego tiene una sola dificultad. Empiezas con **cinco vidas**. Cada vida resiste tres impactos y el avión se vuelve rojo a medida que recibe daño.

### Comandos de vuelo

| Di… | Y el avión… |
| --- | --- |
| **«izquierda»** / **«derecha»** | se mueve un carril (hay 9). Tras 1,5 s sin órdenes vuelve solo al centro. |
| **«pium»**, **«disparar»** o **«fuego»** | dispara una ráfaga de 6 tiros en 1 s (las 3 palabras hacen lo mismo). Hay 3 cargas; al gastarlas se recargan en 2 s. |
| **«bomba»** | lanza una bomba recta hacia arriba; su explosión cubre cerca de 3/4 del ancho de la pantalla. Empiezas con 3 (el contador ×3 está sobre tus vidas). |
| **«pushhh»** (un soplido) | se impulsa hacia delante unos 2 s. |

En combate, **«para»** y **«parar»** disparan y no pausan: el reconocedor suele escribir «para» cuando alguien dice «dispara», y una pausa en plena ráfaga sería peor que un disparo de más.

No hace falta pronunciar perfecto: basta con que se entiendan **al menos 3 letras** de la orden. El juego acepta **«pim»** o **«ium»** como «pium», **«omba»** o **«BOMMMBA»** gritado como «bomba», **«ushhh»** o **«fushh»** como «pushhh», y **«recha»** o **«isquierda»** para moverse. Antes de jugar hace una **prueba de voz** que aprende tu forma de decir cada orden.

<details>
<summary><strong>Comandos para navegar por los menús, pausar y guardar</strong></summary>

**No hace falta tocar nada** (desde la versión 1.3): al terminar la carga el micrófono se enciende solo; la primera vez el navegador pregunta si lo permites. Con el micrófono activo, Chrome también deja encender el sonido. Desde ahí, todo se maneja con la voz. Una barra abajo de cada pantalla dice qué decir y muestra lo que entendió el juego.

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

</details>

### Ítems y mejoras

Recoge las mejoras pasando sobre ellas con el avión. Cada ítem añade **200 puntos** al resultado final.

| Ítem | Por misión | Efecto |
| :---: | :---: | --- |
| <img src="assets/sprites/items/bombas.webp" width="52" alt="Recarga de bombas"><br>**Bombas** | 5 | Recuperas una bomba. Puedes llevar hasta tres. |
| <img src="assets/sprites/items/doble.webp" width="52" alt="Disparo doble"><br>**Disparo doble** | 4 | Con la primera mejora disparas por ambas alas. La segunda vuelve los proyectiles azules y más rápidos, y la ráfaga pasa de 6 a 8 disparos. Cada mejora posterior añade un disparo hasta llegar a 12. |
| <img src="assets/sprites/items/vida.webp" width="52" alt="Vida extra"><br>**Vida extra** | 2 | Recuperas una vida. Puedes acumular hasta nueve. |

## Capturas

*Estas imágenes muestran el recorrido del juego durante el desarrollo. La versión 1.4.1 tiene una sola dificultad y empieza con cinco vidas.*

### Antes del despegue

| Menú | Elige tu avión | Prueba de voz |
| :---: | :---: | :---: |
| ![Menú principal](docs/capturas/01-menu.webp) | ![Selección de avión](docs/capturas/02-aviones.webp) | ![Prueba de voz](docs/capturas/03-prueba-voz.webp) |

### La invasión y las seis misiones

Sigue la campaña desde el mensaje de los Kódex hasta la pantalla final. Cada mundo tiene dos misiones y un jefe propio.

| Historia | 1-1 · Tierra | 1-2 · Jefe de Tierra |
| :---: | :---: | :---: |
| ![Historia](docs/capturas/04-historia.webp) | ![Misión 1-1 en Tierra](docs/capturas/05-tierra.webp) | ![Jefe de Tierra](docs/capturas/06-jefe-tierra.webp) |

| 2-1 · Mar | 2-2 · Jefe del Mar | 3-1 · Espacio |
| :---: | :---: | :---: |
| ![Misión 2-1 en el Mar](docs/capturas/07-mar.webp) | ![Jefe del Mar](docs/capturas/08-jefe-mar.webp) | ![Misión 3-1 en el Espacio](docs/capturas/09-espacio.webp) |

| 3-2 · Jefe del Espacio | ¡Felicidades! |
| :---: | :---: |
| ![Jefe del Espacio](docs/capturas/10-jefe-espacio.webp) | ![Pantalla final](docs/capturas/11-felicidades.webp) |

## Campaña y puntuación

- **Campaña de 3 mundos y 6 misiones:** 1-1 y 1-2 Tierra, 2-1 y 2-2 Mar, 3-1 y 3-2 Espacio.
- **El reloj de misión marca tres minutos.** A los **2:50** cambia la música y entra el **jefe** del mundo, que aguanta entre 20 y 25 ataques. Al destruirlo pasas a la siguiente misión.
- **Avisos en pantalla:** cada misión empieza con su número y el nombre del mundo. Cuando entra el jefe parpadea «¡ALERTA!», y al derrotarlo aparece «¡MISIÓN CUMPLIDA!» con la puntuación tomada y la misión siguiente. Tras el jefe de la 3-2 se lee «Campaña completada» y se abre la pantalla «¡FELICIDADES!».
- **Enemigos:** mueren con 2–3 disparos. Naves 100 pts, barcos 70, tanques 50 y edificios 30. Lo terrestre destruido deja un cráter.

**Puntuación final** = (puntos por enemigos × segundos completos de juego × número de mundo alcanzado) + puntos de ítems.

Por ejemplo, en el primer mundo, 100 puntos por enemigos durante 30 segundos y dos ítems dan **3 400 puntos**. Los dos ítems aportan 400 puntos después de la multiplicación.

- **La puntuación se toma** al pasar cada misión y cada mundo, al terminar el juego y al perder todas las vidas. Si sales desde la pausa, cuenta la última puntuación tomada.
- **El juego se juega con la voz.** El teclado existe solo como prueba. Al terminar la partida, el ranking indica el **modo de juego** de cada resultado: **Voz**, **Teclado** o **Voz/Teclado**.

## Perfiles y ranking mundial

| Modalidad | Quién juega | Dónde se guarda el resultado |
| --- | --- | --- |
| Invitado | De uno a tres perfiles locales | En el navegador |
| Individual con sesión | Jugador 1 con la misma cuenta al empezar y terminar | Puede competir en el ranking mundial |
| Varios perfiles con una cuenta activa | Jugador 1 e invitados | En el navegador |

En **Mejores puntuaciones**, di «local» o «mundial» para cambiar de clasificación. Cada lista muestra los 20 mejores resultados. En caso de empate, gana el menor tiempo. El ranking público muestra el alias del jugador y mantiene privado su correo.

- El juego **avisa antes de despegar** (en «Elige tu avión») y en los resultados si la partida solo cuenta para el ranking local.
- Si la sesión vence o AWS no responde, la partida termina igual y el resultado se conserva en el ranking local.

<details>
<summary><strong>Cómo configurar las voces y la sensibilidad del micrófono</strong></summary>

- Al pulsar **Juego nuevo** el juego pregunta **¿Cuántos jugadores?** (1, 2 o 3). Cada jugador tiene su **nombre** editable y su **huella de voz**.
- **La primera vez**, la prueba de voz pide decir cada orden **3 veces** (izquierda, derecha, pium, disparar, fuego y bomba, y un soplido) y aprende cómo suena **esa** persona. Cada palabra aprobada se confirma con un aviso grande en verde y un sonido.
- **Las siguientes veces** basta con decir cada orden **una vez**: el juego reconoce al jugador y carga su voz.
- Con almacenamiento local habilitado, el navegador conserva los perfiles y las características acústicas aprendidas. Las grabaciones de entrenamiento no forman parte del ranking.
- Cada jugador puede **repetir la prueba de voz** cuando quiera, desde la lista de jugadores, desde la pausa o desde la propia prueba.
- En **Ajustes** se elige la **sensibilidad del micrófono** (50–200 %), el **filtro de ruido** (TV, voces lejanas) y se pueden **borrar las voces guardadas**.

La sensibilidad inicial es del 130 %. Los volúmenes de música y efectos se ajustan por separado.

</details>

<details>
<summary><strong>Qué ocurre al iniciar y cerrar sesión</strong></summary>

- **Sin sesión**, los jugadores 1, 2 y 3 son **invitados**: juegan igual y sus puntuaciones van al **ranking local** (este navegador).
- **Con sesión de Cognito**, el **Jugador 1** toma el **nickname** de la cuenta (no se edita en el juego mientras dure la sesión) y se marca con 🔒. Los jugadores 2 y 3 siguen como invitados con su nombre. Las huellas de voz no se tocan.
- **Al cerrar sesión** vuelve a verse el nombre local original del Jugador 1: el nickname solo se muestra encima, nunca lo reemplaza.
- **Ranking mundial:** solo entran las partidas **individuales** (1 jugador configurado) del **Jugador 1 con sesión**, con la misma cuenta al empezar y al terminar, y con la puntuación validada por el servidor. Las partidas de 2 o 3 jugadores van solo al ranking local.

</details>

## Cómo funciona la voz

Si Vosk y el navegador oyen el mismo «pium», el juego combina sus respuestas para que una sola orden no consuma dos cargas. Las huellas de voz permiten aprender cómo pronuncia cada jugador sus comandos. Un detector independiente reconoce el soplido.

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

<details>
<summary><strong>Reconocimiento, diagnóstico del micrófono y renderizado</strong></summary>

- **Voz:** la Web Speech API del navegador convierte la voz en texto con resultados parciales, para reaccionar antes de que termines la frase. Un *matcher* propio normaliza gritos y letras alargadas, acepta variantes y errores de pronunciación, reconoce cada orden por trozos de 3 letras o más, une palabras que el reconocedor parte en dos («de recha» → derecha), elige entre varias transcripciones alternativas la que contiene órdenes, ignora palabras comunes («de», «que», «pues») y no cuenta dos veces la misma palabra. El soplido «pushhh» se detecta analizando el audio en tu propio dispositivo (amplificado y sin supresión de ruido, para que responda en ~0,13 s).
- **Vosk en el navegador:** un reconocedor de voz de código abierto (Apache 2.0) que corre dentro de la página con WebAssembly, en un Worker aparte. Solo escucha una lista cerrada de palabras (las órdenes y algunos «señuelos» como «luego» o «juego»), así que elige la orden más parecida aunque se grite, se alargue o se pronuncie mal («dereeeecha», «bonba»), y no envía audio a ningún servidor. Una palabra provisional cuenta si se mantiene 250 ms. Se descarga una sola vez (~45 MB) y queda en una caché propia del Service Worker que no se borra con las actualizaciones del juego.
- **Huella de voz:** un reconocedor propio que corre en el dispositivo, sin internet. Convierte el micrófono en un espectro de 20 bandas cada 10 ms (AudioWorklet), corta cada palabra por energía y la compara con las muestras del jugador mediante *Dynamic Time Warping*. Decide mientras todavía hablas (~0,2 s) y descarta lo que suena lejos o se parece al ruido de fondo medido al empezar la prueba, como la TV. Si otro reconocedor está funcionando, espera a que termines la palabra (se equivoca menos). Un árbitro junta lo que oyen Vosk, la huella y el reconocedor del navegador para que una misma palabra no cuente dos veces.
- **Diagnóstico del micrófono:** la prueba de voz muestra dos barras («Tu voz» y «Ruido») y mensajes guiados: sin permiso, sin micrófono, micrófono ocupado o desconectado, demasiado ruido, voz muy baja o saturada.
- **Juego:** HTML, CSS y JavaScript puro con módulos ES, sin frameworks. Canvas 2D con simulación de paso fijo, separada del render, la voz, el audio y los datos.
- **Liviano para AWS:** los aviones y el jefe espacial son **modelos 3D renderizados a sprites 2D** con Blender, y todo el arte se sirve en WebP. Todo el material gráfico pesa **≈1 MB**. El reconocedor de voz (~45 MB) se descarga una sola vez por navegador, en la pantalla de carga inicial (antes de la prueba de voz, para que nada espere). La música y los efectos se **sintetizan en tiempo real**, así que no se descarga ningún archivo de audio. Un Service Worker guarda el juego en caché.

</details>

## Arquitectura en AWS

Cuando dices «pium», el navegador ejecuta la ráfaga sin esperar una respuesta de AWS. La nube interviene al distribuir el juego, identificar al piloto y validar los resultados de la clasificación mundial. El ranking y el directorio de usuarios se configuraron en **Ohio** (us-east-2).

![Arquitectura de Voz de Combate. Amplify distribuye el juego, Cognito identifica al jugador y API Gateway conecta el navegador con Lambda y DynamoDB.](docs/arquitectura/arquitectura-aws.png)

[Decisiones de arquitectura y recorrido de una partida](docs/AWS.md) · [Plantilla de la pila vdc-ranking](infra/ranking.yml) · [Iconos oficiales de AWS](https://aws.amazon.com/architecture/icons/)

### Qué aporta cada servicio al juego

| Servicio | Qué hace en Voz de Combate | Por qué lo elegimos |
| --- | --- | --- |
| **AWS Amplify Hosting** | Publica el juego por HTTPS desde un archivo ZIP. | El jugador abre un enlace y puede dar permiso al navegador para usar el micrófono. |
| **Amazon CloudFront** | Distribuye el código, las imágenes y el modelo de voz a través de Amplify. | Una copia cercana al jugador puede reducir el tiempo de descarga inicial. |
| **Amazon Cognito** | Gestiona el registro y el inicio de sesión. Cada cuenta tiene un identificador único. | Permite distinguir a dos pilotos con el mismo alias y mantener su correo fuera del ranking público. |
| **Amazon API Gateway** | Permite consultar el top 20 y verifica la sesión al iniciar una partida mundial o enviar un resultado. | Cualquiera puede ver la clasificación, pero solo una cuenta autenticada puede competir. |
| **AWS Lambda** | Comprueba la identidad, el tiempo y los datos de la partida, y recalcula los puntos. | Aplica las mismas reglas a todos los jugadores y rechaza resultados duplicados o incoherentes. |
| **Amazon DynamoDB** | Guarda las partidas abiertas, los resultados y los contadores por cuenta. | Permite localizar una partida por su identificador y consultar los 20 mejores resultados en orden. |
| **AWS IAM** | Define qué operaciones puede realizar la función Lambda y sobre qué recursos. | Limita el acceso a la tabla, el directorio de jugadores y los registros que necesita el ranking. |
| **Amazon CloudWatch Logs** | Conserva los registros de ejecución de Lambda durante siete días. | Permite investigar errores al iniciar una partida o guardar una puntuación. |
| **AWS CloudFormation** | Define los 12 recursos de la pila `vdc-ranking` en una plantilla YAML. | Permite revisar los cambios antes de aplicarlos y conservar la configuración junto al código del juego. |

### De la partida al top 20

1. **Inicio.** El juego solicita a la API un identificador de partida para el Jugador 1 autenticado.
2. **Resultado.** Lambda verifica que la cuenta que envía los datos abrió esa partida. Comprueba el tiempo y calcula los puntos antes de escribir el resultado en DynamoDB.
3. **Consulta.** Cualquier jugador puede consultar el top 20. Cada entorno de Lambda puede reutilizar la lista durante 10 segundos para reducir lecturas.

Cada cuenta puede abrir hasta **40 partidas mundiales por hora**. Si llega al límite, puede seguir jugando en local. Los controles detectan inconsistencias y envíos repetidos. El servidor no reproduce la simulación completa.

### Costo: plan gratuito de AWS

El proyecto está pensado para funcionar en el **plan gratuito de AWS**, usando solo los **créditos que AWS entrega con ese plan** y sin pagar nada de bolsillo.

- **Sin servidores encendidos todo el tiempo:** Lambda y DynamoDB bajo demanda solo consumen cuando alguien consulta el ranking o guarda una partida.
- **Sin servicios de pago adicionales:** no se usa AWS WAF. La protección contra abusos se hace en el propio código y en la configuración: 5 peticiones por segundo en API Gateway, 5 ejecuciones simultáneas de Lambda, 40 partidas por hora por cuenta y el ranking en memoria 10 segundos.
- **Datos que se borran solos:** las partidas abiertas y los contadores vencen con TTL, y los registros de CloudWatch se conservan 7 días.
- **Lo pesado ocurre en el navegador:** la voz, la partida y el dibujo no generan llamadas a AWS. Una partida mundial hace solo dos solicitudes a la API.
- **Alerta de presupuesto activa:** AWS Budgets vigila un tope mensual de **1 USD**. Avisa por correo si aparece cualquier gasto que los créditos no cubran (desde 0,01 USD) y al llegar al 50 %, 80 % y 100 % del tope.

<details>
<summary><strong>Alojamiento, despliegue manual y configuración de la API</strong></summary>

La salida `ApiUrl` de la pila conecta el ranking con el juego. Se configura en [src/config.js](src/config.js) y en la directiva `connect-src` de [las cabeceras de Amplify](infra/amplify/custom-headers.yml). Amplify y Cognito se administran fuera de la pila.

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

</details>

<details>
<summary><strong>Seguridad de las entradas, cuentas y puntuaciones</strong></summary>

### Seguridad de las entradas

- **Nombres de jugador y del ranking:** solo letras (con acentos y ñ), números, espacio, guion y guion bajo, hasta 12 caracteres. Cualquier otro símbolo (`<`, `"`, `;`…) se elimina, también en nombres guardados que alguien edite a mano ([src/voice/voice-profiles.js](src/voice/voice-profiles.js), [src/data/scores-store.js](src/data/scores-store.js)).
- **Sin inyección de código (XSS):** todo texto del jugador se pinta como texto (`textContent`), nunca como HTML. La CSP solo permite el código del propio juego.
- **Sin inyección SQL:** el juego no usa bases de datos SQL. El ranking mundial usa DynamoDB con los valores separados de la consulta.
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

En otra terminal, ejecuta `node --test tests/` para correr las 121 pruebas de la versión 1.4.1.

`get-vosk.mjs` comprueba la huella SHA-256 de cada descarga y adapta el motor para que funcione con la política de seguridad del juego (sin `eval`).

- Pulsa **Juego nuevo**, elige cuántos jugadores son, pulsa **Jugar** junto a tu nombre, elige avión, permite el micrófono y supera la prueba de voz.
- **Teclado de prueba** (sin voz): ← → mover · Espacio pium · B bomba · ↑ pushhh · Esc pausa. Sirve solo para probar; el juego está pensado para la voz y el ranking marca las partidas jugadas con teclado.
- **Android:** conecta el teléfono por USB, ejecuta `adb reverse tcp:8080 tcp:8080` y abre `http://localhost:8080` en Chrome del teléfono.
- **¿No te reconoce?** Abre `http://localhost:8080/diagnostico-voz.html`: muestra el nivel del micrófono, lo que oye el reconocedor y la orden detectada.
- Parámetros de prueba (solo en localhost): `?debug` (texto oído; en localhost, la consola del servidor muestra lo que oye y hace el juego), `?demo` (juega solo), `?mision=2-1`, `?jefe`.

<details>
<summary><strong>Estructura del repositorio</strong></summary>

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

</details>

## Privacidad

El ranking mundial muestra el alias, los puntos, el tiempo, el avión, la misión, el modo y la fecha. Cognito gestiona la cuenta. El identificador interno permite vincular el resultado con el jugador sin publicar su correo.

- El micrófono se usa en los menús, en la prueba de voz y durante la partida y la voz **no se graba ni se guarda**. Vosk y la huella de voz funcionan siempre en tu dispositivo; el reconocimiento de Chrome, que se usa como apoyo, puede procesarse en servidores de Google.
- La **huella de voz** de cada jugador son números que describen cómo suenan sus órdenes. Se conservan en el dispositivo y se pueden borrar desde Ajustes.
- El aviso de almacenamiento permite elegir si el navegador conserva puntuaciones, volúmenes y perfiles de voz entre sesiones. Los resultados enviados al ranking mundial se almacenan por separado en AWS.
- **El repositorio no contiene credenciales, claves ni tokens** de AWS ni de ningún servicio.

## Recursos y autoría

- **Equipo:** participación individual de **Alejandro Villa (DemWolf)**.
- Código, diseño del juego, música y efectos sintetizados: creados durante la hackathon (11–14 de diciembre de 2026).
- Reconocimiento de voz en el navegador: [Vosk](https://alphacephei.com/vosk/) y su modelo pequeño en español (Alpha Cephei, Apache 2.0) con [vosk-browser](https://github.com/ccoreilly/vosk-browser) (Apache 2.0). Se descargan con `tools/get-vosk.mjs`; no se copian en este repositorio.
- Imágenes y modelos 3D: generados con herramientas de IA durante el evento y adaptados al juego (render cenital en Blender y conversión a WebP). Los aviones, enemigos y escenarios son ficticios.
- Documentación del proyecto: [docs/](docs/).

---

<p align="center">Hecho con 🎤 para la Hackathon AWS desde Cero de Código Facilito</p>

> Proyecto independiente de un participante de la hackathon. No es un producto oficial de Código Facilito ni de Amazon Web Services.
