# Reglamento y entrega de la Hackathon AWS desde Cero

Fuente: reglamento de Código Facilito actualizado el 9 de diciembre de 2026 y diapositivas de entregables del evento. Si la organización comunica cambios por sus canales oficiales, aplica la versión actualizada.

## Fechas y participación

- Inicio: viernes 11 de diciembre de 2026, 17:00 (UTC−6).
- Cierre: lunes 14 de diciembre de 2026, 23:59 (UTC−6, hora del centro de México). Las diapositivas indican que el espacio de entrega se habilita el día 14.
- Ganadores: 17 de diciembre de 2026 en el canal de YouTube de Código Facilito.
- Equipos de 1 a 4 personas. Cada participante puede figurar en un solo proyecto. Declara en la entrega a todos y únicamente los integrantes registrados que contribuyeron.
- Para participar, el reglamento indica registro oficial, aceptación de las condiciones, cuenta activa de Código Facilito y acceso al Discord oficial.

## Elegibilidad de la propuesta

- Desarrollar el proyecto durante el periodo oficial.
- Usar servicios de AWS y cumplir la documentación oficial. El reglamento admite cualquier lenguaje y sugiere al menos un servicio de AWS.
- Presentar una propuesta original del equipo. Se excluyen proyectos publicados anteriormente o presentados en otros concursos.
- Respetar derechos de autor, propiedad intelectual, derechos de terceros y código de conducta. El reglamento no especifica si admite activos preparados antes de la hora de inicio. Si aplica a algún PNG, consúltalo con la organización o crea la versión de entrega durante el periodo oficial.
- Enviar por el canal oficial antes del cierre.

## Evaluación

| Criterio | Peso | Cómo demostrarlo en Voz de Combate |
| --- | --- | --- |
| Impacto tecnológico | 25 % | Mostrar una misión completa jugada sin usar las manos durante el vuelo |
| Innovación | 25 % | Mostrar cómo el avance automático y los carriles hacen que las órdenes discretas de voz funcionen en un arcade |
| Uso de AWS | 35 % | Explicar y mostrar el alojamiento y cualquier servicio adicional que integre la versión final |
| Software funcional y entregables | 15 % | Dar al jurado enlaces accesibles al juego, al repositorio y al video |

El diagrama de arquitectura se valora y es opcional. Inclúyelo en el README si ayuda a explicar los servicios que quedaron conectados.

## Lista de entrega

Estado al 13 de diciembre de 2026:

- [x] Título del proyecto: **Voz de Combate**.
- [x] Descripción breve (redactada).
- [x] Reto que resuelve: permitir jugar un arcade aéreo con comandos de voz durante la partida, de forma inclusiva.
- [x] Repositorio público de GitHub con código y README. El README debe incluir requisitos, arranque local, comandos, arquitectura, uso de AWS y enlaces.
- [x] URL pública del juego funcional, verificada desde otra sesión de navegador con el micrófono (probado en otros dispositivos).
- [x] Cuentas de jugador con Amazon Cognito (registro e inicio de sesión, también por voz), versión 1.3.0 en GitHub.
- [x] Versión 1.3.0 publicada en Amplify (despliegue 8), con las cabeceras que permiten el dominio de Cognito.
- [x] Ranking en línea en AWS: opción A, CloudFormation ([infra/ranking.yml](../infra/ranking.yml)) y juego preparado (versión 1.4.0, en GitHub).
- [x] Stack del ranking `vdc-ranking` creado en CloudFormation; su `ApiUrl` está en el juego y en la CSP.
- [x] Puntuación real guardada en el ranking mundial desde localhost con sesión (13/12).
- [x] Update stack con `infra/ranking.yml` sin acentos (13/12, sin reemplazar recursos; datos intactos).
- [x] Versión 1.4.0 publicada en Amplify (despliegue 9) con las cabeceras que permiten la API; el sitio de AWS muestra el ranking mundial.
- [x] Versión 1.4.1 (límite de 40 partidas por hora por cuenta): stack `vdc-ranking` actualizado con vista previa (solo cambian la Lambda, su rol y la integración; la tabla sigue intacta) y publicada en Amplify (despliegue 10).
- [ ] Guardar una puntuación jugando desde el sitio de AWS (para el video).
- [x] `localhost` en Cognito y en `AllowedOrigins` del stack: se mantiene a propósito (decisión del 13/12): permite probar en el equipo del desarrollador; no es un riesgo, porque solo apunta a la propia computadora de quien abre la página y guardar sigue pidiendo sesión. Se puede quitar en cualquier momento sin perder datos.
- [x] Documento de AWS con diagrama (`docs/AWS.md`) y capturas del README al día.
- [x] Alerta de presupuesto en AWS: «gasto minimo codigo facilito», tope mensual de 1 USD con avisos desde 0,01 USD y al 50 %, 80 % y 100 %.
- [ ] Un video por equipo de máximo 5 minutos. Superar el límite descalifica de la elección del ganador. Incluir objetivos, componentes, demostración funcional y uso de AWS. Si se muestra código, omitir información sensible.
- [x] Integrantes: participación individual de Alejandro Villa (DemWolf), declarada en el README.
- [ ] Envío en el canal oficial de Código Facilito antes del cierre.

## Guion sugerido del video

- 0:00–0:35: título, reto, objetivo y mecánica.
- 0:35–2:15: iniciar partida, autorizar el micrófono, mostrar las cinco acciones y terminar la misión.
- 2:15–3:30: explicar cómo funciona el reconocimiento y mostrar el uso de AWS desde la demo. Si quedó ranking, mostrar el puntaje registrado.
- 3:30–4:00: indicar dónde probar la demo y consultar el repositorio.

Reglamento oficial: publicado por Código Facilito en los canales oficiales del evento (actualizado el 9 de diciembre de 2026).
