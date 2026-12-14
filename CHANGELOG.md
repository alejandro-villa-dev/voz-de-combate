# Historial de versiones

La versión actual se ve abajo del menú principal y en la consola del navegador.

## 1.4.1 — 13 de diciembre de 2026 (publicada en AWS, despliegue 10)

- **Límite por cuenta en el ranking mundial:** como máximo **40 partidas por hora** por cuenta de Cognito (`sub`). Se cuenta en la Lambda con un contador atómico en la misma tabla, que se borra solo (TTL). No usa servicios pagos.
- Si se alcanza el límite, la partida se juega igual y el juego avisa que cuenta solo en el ranking local. El aviso es distinto de «sin conexión».
- El ranking público se guarda **10 s en memoria** en la Lambda: muchas consultas seguidas no leen la tabla cada vez. Al guardar una puntuación se refresca.
- La Lambda suma el permiso `dynamodb:UpdateItem`, solo sobre su tabla.
- Lo que no cubre: quien ataca **sin sesión** no tiene «usuario». API Gateway lo rechaza antes de la Lambda (401) y lo frena el límite general de 5 peticiones por segundo. Limitar por IP requeriría AWS WAF, que tiene costo.
- 4 pruebas nuevas (121 en total).

## 1.4.0 — 13 de diciembre de 2026 (publicada en AWS, despliegue 9)

- **Invitados y cuenta:** sin sesión, los jugadores 1, 2 y 3 son invitados y van al ranking local. Con sesión de Cognito, el **Jugador 1** usa el **nickname** de la cuenta (bloqueado mientras dure la sesión, con 🔒); los jugadores 2 y 3 siguen como invitados. El nombre local y las huellas de voz no se tocan: al cerrar sesión vuelve el nombre original.
- **Ranking mundial** (infra/ranking.yml, por crear en AWS):
  - solo partidas individuales del Jugador 1 con sesión, con la misma cuenta al empezar y al terminar;
  - el servidor pone el nombre (nickname verificado de Cognito) y recalcula el score; el navegador no envía ni el nombre ni el score;
  - cada partida pertenece al `sub` que la abrió y se registra una sola vez;
  - si la sesión vence o AWS no responde, el resultado queda en el ranking local.
- **Avisos:** en «Elige tu avión» y en los resultados se dice si la partida cuenta para el ranking mundial o solo para el local.
- **«Mejores puntuaciones»** con pestañas **🌎 Mundial** (pública) y **🏠 Local**; por voz «mundial» o «local».
- La cuenta muestra el nickname, nunca el correo.
- Lambda: permiso de solo lectura `cognito-idp:ListUsers` limitado al grupo de usuarios del juego (para el nickname cuando el token no lo trae).
- **Stack `vdc-ranking` creado en AWS** (CloudFormation, us-east-2, 13/12) por el dueño del proyecto. El juego apunta a su API (`RANKING.apiUrl`) y la CSP (`connect-src`) la permite. Comprobado: consulta pública 200, guardar sin sesión 401, CORS solo para Amplify y localhost. **Primera puntuación real** guardada desde localhost con sesión iniciada: el servidor puso el nickname de la cuenta y el modo «Voz».
- `infra/ranking.yml` queda solo en ASCII: al subirlo, CloudFormation cambió los acentos por «?». Los mensajes de la Lambda usan escapes (`\u00f3`) y siguen saliendo con acento. Hay una prueba que lo vigila. Aplicado en AWS el 13/12 con un conjunto de cambios revisado (sin reemplazar recursos; la tabla y sus puntuaciones intactas).
- 17 pruebas nuevas: invitados, sesión, cierre de sesión, multijugador, cambio de cuenta, sesión vencida, fallos de conexión y la Lambda (extraída del propio YAML).

## 1.3.0 — 13 de diciembre de 2026 (publicada en AWS, despliegue 8)

- **Sin ningún toque al empezar:** al terminar la carga el micrófono se enciende solo y se pasa directo al menú. Con el micrófono activo Chrome también deja encender el sonido. La primera vez el navegador pregunta si permite el micrófono. Si no se puede, la pantalla de inicio explica qué pasó y ofrece un toque como respaldo.
- **Registro e inicio de sesión con Amazon Cognito** (para el ranking mundial):
  - página de Cognito con PKCE, sin librerías y sin contraseñas en el juego;
  - los tokens solo en memoria, nunca en pantalla;
  - en el menú principal, en «Mejores puntuaciones» y en los resultados («regístrate o inicia sesión para que tu próxima puntuación se guarde en el ranking mundial»);
  - por voz: «iniciar sesión», «entrar», «registrarme», «crear cuenta», «cerrar sesión».
  - Cognito ya está creado en AWS (us-east-2), con las direcciones de retorno y de cierre de sesión del sitio de Amplify y de localhost. Las puntuaciones todavía se guardan en el navegador; el ranking en línea es el siguiente paso.
- El menú explica qué decir en los menús y en la partida.
- **Disparo doble:** la 2.ª vez (azul) suma **2 disparos** a cada ráfaga (6 → 8); cada doble siguiente suma **1 más**, hasta 12.
- **Modo de juego en el ranking:** columna «Modo» con **Voz**, **Teclado** o **Voz/Teclado**, según cómo se jugó la partida. Las puntuaciones anteriores siguen valiendo.
- Los nombres de los jugadores solo aceptan letras, números, espacio y guiones (como el ranking). Los nombres guardados también se limpian.
- Resultados y menú principal compactos para que todo quepa en pantalla.

## 1.2.0 — 12 de diciembre de 2026

- **Menús por voz.** Todo se maneja con la voz después de un solo toque en la pantalla de inicio (Chrome lo exige para usar el micrófono y el sonido).
  - Palabras tolerantes para quien pronuncia distinto: «jugar» también es «ugar», «juar», «uar» o «juego nuevo»; «ajustes» también es «configuración»; «volver» también es «atrás», «retroceder» o «vuelve atrás»; «puntuaciones» también es «mejores puntuaciones» o «top».
  - «jugador uno/dos/tres», «dos jugadores», «borrar usuario uno/dos/tres» (con confirmación «sí»/«no»), «elegir» avión, «aceptar»/«rechazar» en el aviso de privacidad.
  - Pausa en combate: «pausa», «pausar», «detente», «stop» o «alto». En combate «para» y «parar» siguen disparando, porque el reconocedor escribe «para» cuando alguien dice «dispara».
  - En pausa: «continuar», «repetir prueba de voz», «salir». Al terminar: «otra vez», «guardar», «puntuaciones», «salir».
  - Vosk usa una lista de palabras para los menús y otra, más corta, para el combate y la prueba de voz.
  - Una barra en cada pantalla dice qué decir y muestra lo que entendió el juego.
- **5 vidas** al empezar (antes 3) y nuevo ítem **vida extra** (+1 vida, máximo 9).
- Ítems por misión: 5 recargas de bombas, 4 dobles disparos y 2 vidas extra.
- El Ala Nocturna y el Flecha Negra se dibujan más grandes: los 4 aviones tienen un tamaño parecido, unos un poco más grandes que otros.
- Se quitó la dificultad «Difícil».
- Micrófono al 130 % por defecto (antes 115 %).
- El micrófono queda encendido en los menús (antes se apagaba al volver al menú).

## 1.1.0 — 12 de diciembre de 2026

- **Vosk:** reconocimiento de voz dentro del navegador, sin internet, con una lista cerrada de palabras.
- Pantalla de carga con los 4 aviones mientras se descarga el reconocedor (una sola vez; después sale de la caché).
- «ataca», «atacar» y «pum» también disparan.
- Menos órdenes equivocadas y 312 casos de prueba de voz permanentes.

## 1.0.0 — 12 de diciembre de 2026

- Primera versión publicada en AWS Amplify Hosting.
- Campaña de 3 mundos y 6 misiones con jefes, ítems e historia.
- Huella de voz por jugador (hasta 3 jugadores), filtro de ruido y prueba de voz.
- Ranking local protegido contra puntuaciones manipuladas.
