# Historial de versiones

La versión actual se ve abajo del menú principal y en la consola del navegador.

## Sin publicar

- Los nombres de los jugadores solo aceptan letras, números, espacio y guiones (como el ranking). Los nombres guardados también se limpian.
- El formulario para guardar la puntuación rechaza en pantalla los caracteres no permitidos.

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
