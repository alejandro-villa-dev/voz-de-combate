# Voz de Combate — plan de implementación para Claude

## Decisiones vigentes (13 de diciembre de 2026, versión 1.4.1, publicada en AWS)

Este plan es la especificación original. Donde choque con esta lista, manda la lista:

- **Solo voz para jugar.** No hay botones ni teclado como forma de jugar. **Ni siquiera hace falta tocar al empezar:** el micrófono se enciende solo al terminar la carga y, con el micrófono activo, Chrome deja encender el sonido. El toque queda solo como respaldo si el navegador lo bloquea. **Los menús también van por voz**, con palabras tolerantes («ugar», «juar», «uar» = jugar; «configuración» = ajustes; «atrás» = volver).
- **Debe funcionar con o sin ruido de fondo** y con los equipos tal como vienen: no se toca la configuración de Windows ni los controladores.
- **Reconocimiento:**
  - reconocedor del navegador (Chrome);
  - **Vosk** dentro del navegador, sin internet, con una lista de palabras para los menús y otra para el combate;
  - **huella de voz** por jugador (hasta 3 jugadores);
  - detector de soplido.
  - El modelo de Vosk se descarga en la pantalla de carga, antes de todo.
- **Disparo:** «pium», «disparar», «fuego», «ataca», «atacar» y «pum». En combate «para» y «parar» también disparan. La pausa en combate es «pausa», «detente», «stop» o «alto».
- **Partida:** **5 vidas** (no 3) y una sola dificultad (**se quitó «Difícil»**). Ítems por misión: 5 bombas, 4 dobles disparos y 2 vidas extra (máximo 9 vidas).
- **Disparo doble:** la 2.ª vez (azul) suma 2 disparos a cada ráfaga (6 → 8); cada doble siguiente suma 1 más, hasta 12.
- **Modo de juego:** el ranking muestra si la partida se jugó con Voz, Teclado o Voz/Teclado.
- **Aviones:** el dibujo de cada avión tiene su propia escala, para que los cuatro se vean de tamaño parecido. El área de impacto es igual para todos.
- **Micrófono:** sensibilidad por defecto del 130 %. El micrófono queda encendido en los menús.
- **Versión** visible en el menú; historial en [CHANGELOG.md](../CHANGELOG.md).
- **AWS:**
  - Amplify Hosting en **us-east-2**, con despliegue manual por zip y sin conectar GitHub;
  - el juego solo arranca en su dominio de Amplify y en localhost;
  - **no se crean buckets de S3**: Amplify los administra por dentro.
- **Cuentas con Cognito: hechas.** Grupo de usuarios en us-east-2 con la página de inicio de sesión de Cognito (PKCE, cliente público sin secreto, tokens solo en memoria). Se entra y se registra desde el menú, el ranking y los resultados, también por voz. Direcciones permitidas: Amplify y `http://localhost:8080/` (localhost se mantiene a propósito (decisión del 13/12): permite probar en el equipo del desarrollador; no es un riesgo, porque solo apunta a la propia computadora de quien abre la página y guardar sigue pidiendo sesión).
- **Jugadores y cuenta:** sin sesión, los 3 jugadores son invitados (ranking local). Con sesión, el Jugador 1 usa el nickname de Cognito (no editable mientras dure la sesión); los jugadores 2 y 3 siguen invitados. El nombre local y las huellas de voz nunca se sobrescriben; al cerrar sesión vuelve el nombre local.
- **Ranking mundial (API Gateway HTTP API + Lambda + DynamoDB):** **opción A, CloudFormation**, en [infra/ranking.yml](../infra/ranking.yml). Lo crea el dueño del proyecto en su cuenta; Claude no despliega. **Stack `vdc-ranking` creado el 13/12**; el juego ya apunta a su API.
  - Solo partidas individuales del Jugador 1 con sesión, misma identidad (`sub`) al empezar y al terminar, una sola vez por partida, score recalculado en la Lambda.
  - El nombre lo pone el servidor: nickname del token verificado o, si no viene, de Cognito (`ListUsers`, solo lectura, solo este grupo de usuarios). El correo nunca se guarda ni se muestra.
  - El servidor rechaza partidas declaradas de 2 o 3 jugadores; la sesión prueba la cuenta, no que la persona jugó sola.
  - Sin conexión o con la sesión vencida, el resultado queda en el ranking local.
  - **Límite por cuenta: 40 partidas por hora**, en código (Lambda + DynamoDB), sin WAF ni otros servicios pagos. Cero gasto: decisión del 13/12.
  - Pestañas Mundial (pública) y Local en «Mejores puntuaciones».
  - Opción A: CloudFormation (recomendada).
  - Opción B: a mano en la consola.
  - En ambas, el dueño del proyecto crea los recursos en su cuenta.
- **Reglas de trabajo:**
  - cero costo fuera de la capa gratuita;
  - nunca claves ni tokens en el repositorio;
  - todo lo publicado respeta las bases del evento;
  - sí explícito antes de cada acción en AWS o subida a GitHub.
- **Seguridad de entradas:**
  - nombres limitados a letras, números, espacio y guiones (12 caracteres) y pintados como texto;
  - CSP estricta;
  - CORS de la futura API limitado al dominio del juego.

## Objetivo

Construir un shooter arcade 2D de vista cenital con desplazamiento vertical. El marco completo de juego, incluida la franja inferior, es vertical **9:16**. La misma versión web debe funcionar en navegador de PC y Android. La voz es una mecánica del juego. Los comandos de voz «izquierda» y «derecha» controlan el movimiento lateral y «pium» activa el disparo.

## Alcance completo

Claude debe implementar y validar el juego descrito aquí por fases. La prueba inicial es un tramo técnico previo. La campaña jugable tiene **seis misiones en este orden: Tierra 1, Tierra 2, Mar 1, Mar 2, Espacio 1 y Espacio 2**. Cada partida empieza con 5 vidas (decisión del 12/12; antes 3), cronómetro y score en cero, y el avión en el carril 0. Usa los recursos existentes, registra las pruebas pendientes y completa primero la versión local.

## Primera tarea para Claude: prueba local

1. Empieza con **HTML, CSS y JavaScript puro**, con Canvas 2D para dibujar la partida. Monta un tramo corto de prueba vertical 9:16, independiente de las seis misiones de campaña, con un avión, un enemigo, nueve carriles y HUD básico. Usa el PNG del avión disponible para la primera prueba. Mantén voz, simulación, render, audio y HUD en módulos separados para reutilizarlos.
2. Prueba en Chrome de PC y Android con un micrófono real. Arranca en localhost en PC y usa un origen seguro accesible desde Android. Verifica que «izquierda» y «derecha» mueven un carril, que el retorno comienza tras 1.5 s sin órdenes de movimiento y que «pium» dispara seis veces en un segundo. Comprueba el movimiento durante la ráfaga, las tres cargas y los dos segundos de recarga. Prueba con música y efectos activos, también por el altavoz del teléfono. Registra latencia, órdenes perdidas, activaciones falsas y fluidez en ambos dispositivos. Una vez estable el disparo, incorpora «bomba» y «pushhh» al mismo tramo de prueba. Verifica su uso combinado con movimiento y disparo. Si falta un dispositivo, marca esa comprobación como pendiente.
3. **Si el prototipo cumple, continúa sin frameworks. Si falla la prueba, pasa directamente a Angular** y reutiliza los módulos de Canvas, simulación y audio. Angular alojará el menú, los ajustes, el HUD y la pantalla de juego. Si el fallo era del reconocimiento, cambia o ajusta el detector de las órdenes de voz y repite la misma prueba en Angular. Cambiar de framework por sí solo no cambia el reconocimiento del navegador.
4. Cuando pase la prueba, termina el juego en local con las seis misiones. Muestra el score localmente y mantén el acceso a datos separado de la partida. **Deja para después el despliegue en AWS, Cognito y la base de datos.** El resto de este documento describe esa fase posterior y los entregables del bootcamp.

## Audio local y carga de recursos

- Separa **Música** y **Sonido** para controlar ambos volúmenes desde Ajustes. Usa música en bucle para menú, Tierra, Mar y Espacio. Añade efectos de disparo, impacto, pérdida de vida, recarga, victoria y derrota.
- Usa un efecto de disparo que se distinga de la palabra «pium». Verifica con audio real que la música y los efectos permitan reconocer la voz.
- Carga imágenes y audio de la misión actual. Prepara la siguiente durante la transición. Los modelos 3D de los aviones sirven para prerenderizar poses de alabeo. El navegador carga los sprites exportados. Barcos y tanques siguen como sprites fijos en el mapa.

## Tecnología

- **HTML y CSS** para menú, ajustes, resultados y HUD.
- **JavaScript moderno con módulos ES** para el juego, la voz y la integración con AWS. JavaScript usa **Canvas 2D**, una API nativa del navegador, para dibujar el escenario, las naves y los disparos. No requiere jQuery ni un framework. Ejecuta el render con requestAnimationFrame y mantén la simulación con paso fijo. Separa render, simulación, entrada de voz y persistencia. Usa un servidor HTTP local y HTTPS en la demo pública.
- **APIs del navegador** para captar el micrófono y detectar «izquierda», «derecha», «pium», «bomba» y el sonido provisional «pushhh». Solicita permiso mediante una interacción del jugador. Mide compatibilidad y latencia en la prueba local. Si es necesario, usa Web Audio para alimentar un detector dedicado a esos tres comandos.
- **Amazon Cognito User Pools** para las cuentas de jugadores. Propuesta de persistencia en AWS: API Gateway HTTP API, Lambda y DynamoDB. Usa un adaptador local durante el desarrollo hasta disponer de la configuración AWS.

## Menú y ajustes

| Pantalla | Contenido |
| --- | --- |
| Principal | **Juego nuevo**, **Mejores puntuaciones** y **Ajustes** (la dificultad «Difícil» se quitó en la versión 1.2). |
| Ajustes | Volumen de **Sonido** (efectos), volumen de **Música** y **Volver**. |

Selecciona **Normal** al iniciar por defecto. Juego nuevo inicia la partida con la dificultad seleccionada. Persiste los dos volúmenes en el navegador y aplica cada uno a su canal. Propón diferencias de dificultad en una configuración central, con valores ajustables durante las pruebas.

## Partida y HUD

| Indicador | Comportamiento |
| --- | --- |
| Vidas | Empieza con **5 vidas** (máximo 9 con el ítem de vida extra). Actualiza el HUD al perder una. Con 0 vidas termina la partida. |
| Tiempo | Cronómetro transcurrido desde 00:00. Se propone acumular el tiempo activo de la partida y detenerlo durante pausas y transiciones. |
| Puntuación | Empieza en 0, se actualiza durante la partida y genera el **score final** al terminar. Los valores por acción quedan por definir. |
| PIUM | Medidor de tres cargas para las ráfagas de voz. |

Propuesta inicial: vidas, tiempo y puntuación continúan al cambiar de misión. **Juego nuevo** reinicia los tres valores. Verifica que la misión se pueda completar con voz en PC y Android. Usa una interacción inicial para habilitar el micrófono. Muestra el estado del micrófono y del permiso durante la partida.

## Franja inferior del HUD

- Mantén todo el marco en **9:16** (por ejemplo, 540 × 960 de resolución lógica). Escálalo proporcionalmente en PC y Android. Centra el marco y usa márgenes cuando sobre espacio. Reserva una franja dentro del 9:16 para el HUD, debajo del área jugable. La cámara, los carriles, el spawn y las colisiones usan únicamente el área jugable.
- Usa el marco gráfico de cuatro compartimentos estilo arcade de los 90. El PNG vacío es la base para implementación y la imagen con datos es una maqueta. Recorta el margen alfa exterior del PNG base para ajustar su caja antes de escalar. Mantén una capa de interfaz aparte del desplazamiento del escenario.
- De izquierda a derecha: miniatura del sprite real del avión seleccionado con **×3** al empezar y el número actual de vidas junto a él, **TIEMPO** con formato MM:SS, **SCORE** y el icono **PIUM**. Vidas en la esquina inferior izquierda. Los valores se actualizan en HTML.
- PIUM conserva íntegros sus colores originales con 3 cargas. Con 2, 1 y 0 cargas muestra 2/3, 1/3 y 0 del icono a color. La parte gastada queda en escala de grises y la geometría y las letras siguen visibles. Durante la recarga, recupera el color progresivamente en 2 segundos. Prueba los cuatro niveles y la recarga con el HUD al ancho real de Android.

## Movimiento por voz

- Prototipo con **9 carriles**: -4, -3, -2, -1, 0, +1, +2, +3 y +4. Configura el número de carriles por lado para comparar con 11 y 13 en PC y Android. Todos deben caber en el ancho útil, incluyendo el sprite completo en los extremos.
- La nave empieza en 0. Cada «derecha» o «izquierda» reconocido mueve un carril en ese sentido. Los comandos consecutivos se acumulan hasta el extremo, sin salir del área jugable. Cada comando distinto, incluso si apunta hacia afuera desde el extremo, reinicia la espera de **1.5 segundos**. Una misma detección del reconocedor solo cuenta una vez.
- Tras 1.5 segundos sin comandos válidos, la nave vuelve suavemente a 0 pasando por los carriles intermedios. Un comando nuevo interrumpe el retorno y mueve un carril desde el último carril lógico alcanzado. Ajusta la velocidad del retorno en el prototipo. Aplica las colisiones sobre la trayectoria de la nave.
- Prueba ambos sentidos, comandos opuestos, repeticiones rápidas, saturación, interrupción del retorno y diferentes anchos de pantalla.

## Disparo por voz y recarga

- La nave empieza con **3 cargas**. Cada «pium» aceptado gasta una carga de inmediato y programa **6 disparos en 1 segundo**. Si el arma está libre, el primer disparo sale al instante. Los cinco siguientes salen cada 1/6 de segundo. La ventana completa de una ráfaga dura 1 segundo.
- Las ráfagas se ejecutan en cola, sin superponerse. Tres «pium» seguidos producen **18 disparos durante 3 segundos**. Al gastar la tercera carga, se bloquean nuevos «pium». Los comandos durante el bloqueo se descartan y las ráfagas ya aceptadas se completan.
- Propuesta para fijar el inicio de la recarga: al terminar la última ráfaga aceptada, el medidor se rellena de forma continua durante **2 segundos** y se desbloquea al quedar completo. Si se usaron una o dos cargas y se deja de disparar, aplica la misma recarga tras vaciar la cola. Si todavía queda una carga disponible, otro «pium» puede interrumpir esa recarga parcial y gastarla. Una vez gastada la tercera, el bloqueo dura hasta la recarga completa.
- Usa el PNG final `HUD/PIUM explosivo de cómic noventero.png`. Incorpóralo al proyecto como `assets/hud/pium-comic.png`. Conserva la transparencia y la proporción del original. El texto entintado y la explosión irregular corresponden al diseño aprobado para esta iteración. Las letras sobresalen de la explosión por ambos lados.
- En el HUD en HTML y CSS, superpón dos copias alineadas del PNG y recorta la capa superior con CSS: una desaturada en escala de grises como base y otra a todo color recortada horizontalmente para indicar el nivel de carga. Muestra cortes en 1/3 y 2/3. Reduce un tercio del relleno con cada «pium» aceptado y anima la recuperación durante los 2 segundos de recarga. Mantén la palabra legible en la base incluso con el medidor vacío. Señala el bloqueo con un candado pequeño y verifica legibilidad en PC y Android.
- Cada disparo sale desde la posición actual de la nave. Los comandos de movimiento siguen activos durante las ráfagas y la recarga. «Pium» no reinicia la espera de 1.5 segundos para volver al centro.
- En partidas con score guardable, el servidor valida las cargas, el bloqueo, los tiempos de ráfaga, los disparos y la recarga. El cliente predice el efecto y el medidor para responder al instante y corrige ambos con el estado del servidor.
- Prueba tres activaciones consecutivas, un cuarto «pium» bloqueado, 18 disparos en 3 segundos de ráfaga, desbloqueo tras 2 segundos de recarga, y movimiento durante el disparo.

## Bomba e impulso por voz

| Entrada | Acción |
| --- | --- |
| **pium** | Ataque principal. Activa la ráfaga y consume una carga PIUM según las reglas anteriores. |
| **bomba** | Lanza una bomba desde la posición actual del avión, en línea recta hacia arriba, manteniendo la coordenada horizontal del lanzamiento. |
| **pushhh** | Sonido provisional para activar un impulso hacia delante durante aproximadamente **2 segundos**. El avión sube en el área jugable y después vuelve suavemente a su altura habitual. |

- **Bomba:** para la primera prueba, interpreta el 50 % del mapa como la línea del **50 % de la altura visible del área jugable**, medida sin el HUD. La bomba viaja hasta esa línea. Si un impulso ya puso al avión en esa línea o más arriba, usa como destino provisional medio alto de pantalla por delante de la posición de lanzamiento, limitado al borde superior. Quedan por definir el efecto de impacto, el daño, el radio y la disponibilidad.
- **Impulso:** usa un desplazamiento vertical independiente del movimiento horizontal. Durante el avance y el regreso, procesa «izquierda», «derecha», «pium» y «bomba». Cada ataque sale de la posición actual y el retorno vertical conserva el carril que corresponda en ese momento. Ajusta la distancia y la duración del regreso en el prototipo. El sonido final de activación se decide después de probarlo con micrófono y audio del juego.
- **Validación:** prueba en PC y Android la trayectoria recta de la bomba, el impulso de ~2 segundos, el regreso vertical y la combinación de movimiento y ataque durante el impulso. En la fase AWS, el servidor valida y simula la bomba y el impulso en partidas con score guardable.

## Latencia de voz

- Prueba detección local de los comandos y el sonido de impulso en español, con el micrófono activo durante la partida. Considera AudioWorklet para el procesamiento de audio y un worker si el reconocedor lo necesita. Evita esperar una ida y vuelta al servidor para mostrar el movimiento.
- Mide desde el final de la palabra hasta el primer movimiento visible, con mediana y percentil 95, en PC y Android. Registra falsos positivos, comandos omitidos y duplicados, con música y efectos activos. Calibra con estas mediciones antes de fijar un objetivo de latencia.

## Autoridad del servidor (fase posterior a la validación local)

- El navegador puede modificarse. Para partidas con score guardable, el cliente predice el movimiento localmente y corrige su estado con el servidor. El servidor simula la partida y controla carriles, espera, retorno, enemigos, colisiones, vidas, tiempo y puntuación. Los invitados pueden jugar en modo local sin guardado.
- Autentica la partida guardable con Cognito antes de empezar. Asocia la sesión al identificador del usuario validado por el servidor. El cliente envía intenciones de movimiento, disparo, bomba e impulso con secuencia, y el servidor comprueba pertenencia a la partida, orden, duplicados y frecuencia. Ignora posiciones, vidas y scores declarados por el cliente. Guarda únicamente el resultado calculado por el servidor, de forma idempotente.
- Valida esquema y tamaño de entradas, limita frecuencia y aplica permisos mínimos. Mantén secretos y credenciales del lado del servidor. El reconocimiento local no demuestra que una orden provenga de una persona hablando. Prueba manipulación de valores del cliente, repetición de eventos y acceso sin sesión como casos defensivos.


## Campaña de seis misiones

| Orden | Ambiente | Misión |
| --- | --- | --- |
| 1 | Tierra | Tierra 1 |
| 2 | Tierra | Tierra 2 |
| 3 | Mar | Mar 1 |
| 4 | Mar | Mar 2 |
| 5 | Espacio | Espacio 1 |
| 6 | Espacio | Espacio 2 |

Usa una configuración por misión para cargar escenario y enemigos. Aprovecha los PNG cenitales ya generados: naves y tanques, nubes, árboles, arbustos, borde montañoso, tierra, agua, edificios y campo de asteroides. Comprueba los empalmes del terreno al desplazarse y el contraste de los sprites sobre cada fondo.

## Inicio de sesión y guardado del score (fase AWS)

1. Permite jugar como invitado. Muestra el score al terminar, incluso sin sesión.
2. Ofrece inicio de sesión desde resultados para comenzar una nueva partida con score guardable. Para guardar la partida actual, la sesión autenticada debe existir desde el inicio.
3. Configura Cognito como cliente público de aplicación web, con autorización por código y PKCE. Usa las cuentas del propio juego.
4. Protege `POST /scores` con el autorizador JWT de API Gateway. Usa el token de acceso y un alcance de escritura. Lambda toma el identificador del jugador del claim `sub` validado, guarda en DynamoDB el resultado calculado por el servidor para esa partida.
5. Guarda identificador de partida, identificador de jugador, puntuación, dificultad, tiempo activo, última misión alcanzada y fecha del servidor. Usa una clave única por jugador y partida y escritura condicional para evitar duplicados al reintentar.
6. Si la sesión vence o falla la red, muestra el estado y permite reintentar. Confirma el guardado después de la respuesta exitosa del servidor.


## Base de datos mínima (fase AWS)

Usa una sola tabla DynamoDB con dos tipos de registro. Conserva el nombre y correo en el perfil privado, y vincula cada score mediante el ID interno del jugador.

| Registro | Clave de partición | Clave de ordenación | Datos |
| --- | --- | --- | --- |
| Perfil | PLAYER#<sub> | PROFILE | Nombre visible y correo verificado de Cognito |
| Resultado | PLAYER#<sub> | SCORE#<idPartida> | Score calculado por el servidor, dificultad, tiempo, última misión y fecha |

- Usa Cognito para el inicio de sesión. Obtén el identificador y el correo verificado de la identidad autenticada en el servidor. Valida el nombre visible. Las contraseñas quedan a cargo de Cognito.
- Guarda el score al final de la partida autenticada. Obtén el identificador del jugador de la sesión y el score de la simulación del servidor. Evita duplicados con escritura condicional. Los invitados pueden jugar y ver su resultado.
- Mantén el correo privado. Si luego se muestra una tabla pública, devuelve solo el nombre visible y los datos públicos del score. La aplicación web llama a la API y la API accede a DynamoDB con permisos mínimos.
- Para simplificar, empieza con un solo flujo de guardado y resultados personales. Durante el desarrollo local usa datos de prueba en memoria. Después conecta Cognito, la API y la tabla en AWS.

## Lista de aceptación del proyecto

1. Menú, dificultad y ajustes. Comprueba que los dos volúmenes se conservan al recargar y afectan canales distintos.
2. Prototipo Canvas 2D con una nave, un tanque y el HUD. Comprueba el inicio con 3 vidas, el fin a 0, el avance del cronómetro y el reinicio de los tres valores al comenzar otra partida.
3. Prueba la entrada de voz en PC y Android antes de extenderla a la campaña. Comprueba que izquierda y derecha responden con rapidez y que las repeticiones y el retorno funcionan.
4. Integra las seis misiones en el orden de la tabla y verifica la transición con ambos niveles de dificultad.
5. Integra el login y guardado. Prueba invitado, usuario autenticado, sesión vencida y reintentos sin duplicados. Implementa y prueba localmente primero. Antes de provisionar recursos AWS, revisa el costo estimado con el presupuesto del proyecto.

## Documentación

- [Acceso al micrófono en navegador](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [Endpoint de autorización de Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html)
- [Autorizadores JWT para HTTP API](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)


## Recursos y ejecución para Claude

Empieza por inventariar el proyecto que abrió Alejandro. Busca los recursos en `naves heroe/`, `enemigos/barcos/`, `enemigos/naves/`, `enemigos/tanques/`, `entorno/` y `HUD/`. Comprueba nombres, extensiones, transparencia y qué aviones tienen GLB. Reutiliza los originales y guarda derivados por separado. Usa este documento como la especificación vigente del juego. Lee `docs/REGLAMENTO_Y_ENTREGA.md` y el reglamento oficial para la entrega. `docs/PLAN_BORRADOR_INICIAL.md` es el primer borrador del evento, con otro nombre, tres carriles y comandos adicionales. Para esta versión usa **Voz de Combate**, nueve carriles iniciales y los comandos **izquierda, derecha, pium y bomba**, además del sonido provisional **pushhh**.

### Modelos, alabeo y enemigos fijos

- Usa los modelos 3D de los aviones como fuente para renderizar poses cenitales transparentes en Blender, con cámara ortográfica fija, morro hacia arriba, mismo pivote, escala y encuadre. Exporta pose nivelada e inclinaciones izquierda/derecha, con poses intermedias si existen. Empieza con un avión jugable y valida el tamaño en Android.
- Desplaza el avión y alabea suavemente según su velocidad lateral. El giro es alrededor del eje nariz-cola, elevando un ala y bajando la otra. Al dejar de desplazarse, nivela el avión incluso en un carril lateral. En el retorno al centro, alabea en el sentido del regreso. Mantén el morro hacia arriba y la colisión independiente de la pose visual. Canvas dibuja las poses ya renderizadas. El GLB sigue siendo el original editable.
- Barcos y tanques son sprites 2D cenitales anclados a coordenadas del escenario. Se ven pasar por la pantalla al avanzar el scroll. Pueden atacar según la configuración de la misión mientras permanecen anclados. Conserva el 3D para los aviones y usa el sprite del avión activo en el indicador de vidas.

### Despliegue y entrega del bootcamp

1. Completa primero el juego local. Valida un tramo de principio a fin y luego integra las seis misiones con pantalla de resultados, victoria, derrota y reinicio. Verifica voz real en Chrome de PC y Android, carriles, retorno, ráfagas, bloqueo, recarga, HUD y ambos niveles de dificultad.
2. Con el juego local funcional, prepara alojamiento HTTPS en AWS (Amplify Hosting como propuesta), Cognito y el guardado con autoridad de servidor. Implementa y prueba el flujo de score antes de anunciarlo. Si el servidor aún no valida una partida, deja el guardado desactivado y documenta su estado. Comprueba permisos del micrófono desde el enlace publicado. Revisa el costo antes de provisionar.
3. Prepara repositorio público en GitHub con código y README, URL pública funcional y un único video de **máximo 5 minutos**. Incluye reto, objetivos, componentes, demo con voz y servicios AWS realmente utilizados. En el README incluye arranque local, controles, arquitectura, AWS y enlaces. Mantén secretos y credenciales fuera del repositorio y del video.
4. Cierre oficial indicado en el reglamento: **14 de diciembre de 2026 a las 23:59 UTC−6**, por el canal oficial de Código Facilito. Confirma el portal de entrega, registro, equipo de 1 a 4 integrantes y autoría de los recursos. El reglamento exige desarrollo durante el evento y originalidad. Si hay activos anteriores al inicio, comprueba con la organización si son admisibles antes de incluirlos, o usa activos preparados durante el evento.
5. Verifica que el repositorio, la demo y el video abran desde otra sesión. Enfoca la demo en los criterios oficiales: impacto 25 %, innovación 25 %, AWS 35 % y software/entregables 15 %. El diagrama de arquitectura es opcional.

Fuentes del evento: [Reglamento y entrega](REGLAMENTO_Y_ENTREGA.md) · reglamento oficial publicado por Código Facilito en los canales del evento.

