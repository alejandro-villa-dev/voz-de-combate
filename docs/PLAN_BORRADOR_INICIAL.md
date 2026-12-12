# Plan de desarrollo para Claude

> **Borrador inicial** escrito al comenzar la hackathon (11 de diciembre de 2026), con nombre y mecánicas provisionales. La especificación vigente es [PLAN_VOZ_DE_COMBATE.md](PLAN_VOZ_DE_COMBATE.md).

## Objetivo

Construye un arcade web original de desplazamiento vertical. El avión avanza automáticamente y todas las acciones de vuelo se ejecutan por voz. El jugador debe poder completar una misión sin usar teclado ni ratón durante la partida. El clic inicial sirve para iniciar y autorizar el micrófono.

Primero implementa y prueba todo en local. Usa JavaScript, HTML, CSS y Canvas. Mantén el reconocimiento de voz separado de la lógica de juego mediante acciones como moverIzquierda, moverDerecha, disparar, lanzarBomba y activarTurbo. Usa los recursos gráficos creados para el proyecto que estén en la carpeta.

## Mecánicas mínimas

| Entrada | Acción |
| --- | --- |
| izquierda | Desplazar un carril hacia la izquierda |
| derecha | Desplazar un carril hacia la derecha |
| pium pium, o fuego | Disparar una ráfaga corta |
| bomba | Activar la bomba especial de la partida |
| gggggg, o turbo | Activar un impulso breve |

- Tres carriles con transición suave y límites laterales. El avión comienza en el centro.
- Una misión de 60 a 90 segundos, con drones u obstáculos, vidas, puntaje, victoria y derrota. Permite volver a jugar al terminar.
- Muestra el estado del micrófono, la última orden detectada, las vidas y si la bomba sigue disponible.
- Guarda el récord local. Si el servicio de ranking se añade después, un fallo de conexión debe dejar la partida jugable.

## Prueba de voz antes de ampliar el juego

1. Arranca un servidor local y prueba en Chrome desde localhost. Empieza con Web Speech API en español y una pantalla simple con tres carriles.
2. Comprueba permisos, errores del micrófono, interrupciones del reconocimiento y órdenes repetidas. Procesa cada resultado una sola vez y evita disparar acciones por coincidencias parciales accidentales. Mantén una sola sesión de reconocimiento activa.
3. Prueba varias veces las cinco acciones con el audio del juego activado. Mide si izquierda y derecha llegan a tiempo para esquivar. La compatibilidad y la disponibilidad del reconocimiento dependen del navegador.
4. Prueba «pium pium» y «gggggg» con el micrófono real. Mantén «fuego» y «turbo» como opciones jugables. Si el dictado no reconoce los sonidos, evalúa un detector dedicado solo después de tener una misión funcional. Indica en el README qué entradas quedaron verificadas.
5. Valida victoria, derrota, reinicio, nueva sesión de micrófono y récord local. El criterio para pasar a AWS es completar una partida de principio a fin por voz.

## Activos y modelos

El usuario pondrá en el proyecto la imagen original de cada avión y los modelos 3D que alcance a generar. Antes de programar rutas, inventaría los archivos reales. Estos nombres son una propuesta.

| Avión | Imagen original | Modelo 3D | Prioridad |
| --- | --- | --- | --- |
| Halcón Gris | naves heroe/Halcón Gris en vista cenital.png | .glb local | Primer avión jugable y primera generación |
| Ala Nocturna | naves heroe/Ala Nocturna en vista cenital.png | .glb local | Segunda generación si hay cupo |
| Flecha Negra | naves heroe/Flecha Negra en vista cenital.png | Opcional | Usar el PNG cenital si solo hay dos generaciones |

- Conserva los PNG originales cenitales con fondo transparente. Guarda los GLB como fuentes de trabajo y exclúyelos de los archivos servidos en la demo web.
- Hunyuan V3.6: 500k caras, textura activada, 2K, PNG, eliminación de iluminación activada y textura sin costuras desactivada. Descarga en GLB. Revisa el primer modelo en Blender antes de gastar la segunda generación.
- Si hay un GLB utilizable, renderiza en Blender con cámara ortográfica cenital fija, nariz hacia arriba, fondo transparente y mismo encuadre y centro para las poses. Empieza con reposo y añade inclinación izquierda y derecha si aporta a la animación.
- Guarda un PNG maestro RGBA de 512 × 512 px por pose. Exporta a WebP con transparencia para Canvas. Empieza con 256 × 256 px y usa 512 si hace falta al tamaño de juego. Propón assets/sprites para los WebP finales.
- Arranca las pruebas locales con el PNG cenital disponible, incluso si todavía falta el GLB. Usa un solo avión jugable para cerrar la misión. Incorpora un selector si queda tiempo y los activos cumplen el reglamento.
- Verifica alas y cola completas, transparencia, centro y escala coherentes entre poses. Las caras del GLB afectan el trabajo en Blender. El navegador solo descarga los sprites que use el juego.

## Después de la validación local

Publica la versión web en AWS Amplify como primera opción y comprueba desde el enlace público que Chrome puede solicitar el micrófono y completar una partida. Si hay tiempo y acceso a AWS, añade un ranking: la web envía el resultado a API Gateway, Lambda lo valida y DynamoDB guarda el puntaje. Mantén las credenciales fuera del navegador y de GitHub. El juego debe poder arrancar y finalizar aunque falle el ranking. Documenta los servicios realmente desplegados y pruébalos desde la URL final.

## Orden de trabajo

- Viernes: prueba del micrófono y de los carriles.
- Sábado: misión completa, HUD, puntaje, gráficos y prueba de voz de principio a fin.
- Domingo: despliegue, verificación desde la URL pública, README y grabación.
- Lunes: revisa enlaces y envía por el canal oficial con margen antes del cierre.

