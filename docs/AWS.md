# Arquitectura de Voz de Combate en AWS

**Versión 1.4.1 · Reto de videojuegos · Hackathon AWS desde Cero 2026**

[Probar el juego](https://main.d2o7sezz9dnx0z.amplifyapp.com/) · [Cómo se juega](../README.md#cómo-se-juega) · [Plantilla de CloudFormation](../infra/ranking.yml)

Cuando alguien dice «pium», el avión debe disparar a tiempo. Cuando termina la partida, los demás jugadores necesitan poder confiar en el resultado. Esos dos objetivos guían la arquitectura. El navegador dibuja y controla la partida. AWS distribuye el juego, identifica a los jugadores y valida los resultados del ranking mundial.

## Qué puede comprobar el jurado

1. **Entrar como invitado.** Permitir el micrófono, elegir un avión y decir «izquierda», «derecha» y «pium». Se puede jugar y consultar el top 20 mundial sin cuenta.
2. **Comparar los dos rankings.** Abrir «Mejores puntuaciones» y alternar entre «local» y «mundial». Una partida de invitados o con varios perfiles participa solo en el ranking local.
3. **Probar el recorrido autenticado.** Iniciar sesión en Cognito antes de comenzar una partida individual con el Jugador 1. Comprobar el alias en pantalla y el aviso de elegibilidad. Al terminar, enviar el resultado. Entrará en el top 20 si alcanza la puntuación necesaria.

## Arquitectura desplegada

Amplify Hosting distribuye el juego. El directorio de Cognito y el ranking están en Ohio (Estados Unidos). El recuadro agrupa los recursos que administra la pila. Amplify y Cognito tienen un ciclo de vida independiente.

![Recorrido del navegador a DynamoDB a través de API Gateway y Lambda](arquitectura/arquitectura-aws.png)

[Ampliar el diagrama](arquitectura/arquitectura-aws.png) · [Iconos oficiales de arquitectura de AWS](https://aws.amazon.com/architecture/icons/)

### Tres órdenes en acción

| Di «pium» | Sopla para avanzar | Di «izquierda» |
| :---: | :---: | :---: |
| ![Orden de disparo en Tierra](capturas/05-tierra.webp) | ![Impulso en el Mar](capturas/07-mar.webp) | ![Movimiento ante el jefe espacial](capturas/10-jefe-espacio.webp) |

*Capturas de desarrollo de tres partidas. La orden reconocida aparece en la parte superior de la escena.*

### Por qué se tomaron estas decisiones

| Decisión | Beneficio para el juego | Costo o límite asumido |
|---|---|---|
| JavaScript y Canvas 2D con sprites generados a partir de modelos 3D | El navegador puede dibujar las maniobras sin cargar un motor 3D completo. | Los ángulos de vista dependen de los sprites preparados. |
| Vosk local, huellas de voz, detector de soplido y reconocimiento del navegador | Un árbitro combina las detecciones para evitar que una orden se ejecute dos veces. La partida no necesita una llamada a AWS por cada palabra. | El modelo de Vosk requiere una descarga inicial de unos 45 MB. El reconocimiento de Chrome puede usar servidores externos. |
| Amplify Hosting con HTTPS y distribución mediante CloudFront | El navegador puede pedir acceso al micrófono desde la URL pública. Se publica un ZIP sin administrar servidores ni una distribución propia. | La publicación es manual. Un cambio en GitHub no actualiza el sitio por sí solo. |
| Inicio de sesión administrado por Cognito | El jugador escribe su contraseña en Cognito. El juego recibe una identidad y puede mostrar un alias. | La participación mundial requiere sesión. El modo invitado sigue disponible. |
| API Gateway y Lambda | La API comprueba la sesión antes de ejecutar las operaciones protegidas. Las reglas de puntuación también se aplican en el servidor. | La primera solicitud puede tardar más si Lambda debe iniciar un entorno de ejecución. |
| DynamoDB bajo demanda | El acceso principal consiste en consultar una clasificación ordenada y buscar partidas por identificador. Una tabla resuelve ambos casos sin administrar una base relacional. | La clave compartida del ranking concentra las lecturas. Habría que medir su capacidad si crece el tráfico. |
| CloudFormation | El jurado puede revisar en un archivo las rutas, los permisos y el código de la función. Los cambios se pueden previsualizar antes de aplicarlos. | Amplify y Cognito se administran por separado. Recrear la pila requiere los identificadores del directorio y del cliente. |

## De una partida a una puntuación

```mermaid
sequenceDiagram
    actor J as Jugador 1
    participant B as Navegador
    participant C as Cognito
    participant A as API Gateway
    participant F as Lambda
    participant D as DynamoDB
    J->>B: Iniciar sesión
    B->>C: Solicitar acceso con PKCE
    C-->>B: Código de autorización
    B->>C: Canjear código con el verificador
    C-->>B: Tokens de sesión
    B->>A: POST /partidas con token
    A->>F: Identidad validada
    F->>D: Comprobar límite y abrir partida
    F-->>A: Identificador de partida
    A-->>B: runId
    Note over J,B: La partida se ejecuta en el navegador
    B->>A: POST /puntuaciones con token, runId y datos
    A->>F: Identidad validada
    F->>D: Consumir partida si pertenece a la cuenta
    F->>D: Guardar resultado validado
    F-->>A: Resultado y alias
    A-->>B: Confirmación
```

El diagrama muestra el recorrido exitoso. Si la sesión vence, se alcanza el límite de partidas o falla la conexión, el juego permite continuar con el resultado local.

| Ruta | Acceso | Qué comprueba o devuelve |
|---|---|---|
| `GET /puntuaciones` | Público | Hasta 20 resultados ordenados por puntos y, en caso de empate, por menor tiempo. |
| `POST /partidas` | JWT válido | Una partida individual del Jugador 1, asociada al identificador de cuenta `sub` y a la hora de inicio del servidor. |
| `POST /puntuaciones` | JWT válido | La misma cuenta debe cerrar la partida. El servidor comprueba el tiempo y recalcula el resultado antes de guardarlo. |

### Identidad, privacidad y límites de la validación

- **Cuenta y alias.** Los tokens permanecen en memoria. El servidor identifica al jugador mediante `sub`. Obtiene el alias del token validado o consulta el directorio de Cognito. Dos personas pueden compartir alias. El ranking público no muestra el correo ni el identificador de cuenta.
- **Puntuación.** El cliente envía datos de la partida. Lambda aplica la fórmula `redondear(puntos de enemigos × segundos completos × mundo) + puntos de objetos`. Comprueba límites de tiempo, misión y objetos. Una partida abierta vence a las cuatro horas.
- **Reintentos.** Una eliminación condicional consume el identificador de partida una sola vez. Como el guardado es una operación posterior, un fallo entre ambas operaciones puede dejar el resultado solo en local. Una transacción sería una mejora futura.
- **Alcance.** Estas reglas detectan resultados incompatibles con la partida y bloquean envíos duplicados. El servidor no reproduce la simulación completa. Tampoco puede demostrar por sí solo si cada acción se realizó por voz o cuántas personas estaban ante el dispositivo.
- **Permisos.** El rol de Lambda limita las operaciones a la tabla del ranking, su grupo de registros y la consulta de usuarios del directorio del juego. El navegador se comunica con la API sin recibir credenciales de AWS para escribir en DynamoDB.

## Rendimiento, costos y operación

| Mecanismo | Configuración de la versión 1.4.1 |
|---|---|
| Descargas | El Service Worker permite reutilizar recursos y el modelo de voz en visitas posteriores. |
| Tráfico de la API | API Gateway tiene un objetivo de 5 solicitudes por segundo y admite ráfagas de 10. Este control no establece un límite monetario. |
| Partidas mundiales | Hasta 40 aperturas por cuenta en cada hora de reloj. Un contador atómico en DynamoDB usa una clave por cuenta y hora. TTL permite retirar los registros vencidos. |
| Lecturas del top 20 | Cada entorno de Lambda puede reutilizar su copia durante 10 segundos. Al guardar, invalida su propia copia. Otro entorno puede mostrar brevemente la clasificación anterior. |
| Diagnóstico | CloudWatch Logs conserva los registros de la función durante siete días. |
| Costos | El consumo depende de las transferencias, solicitudes, ejecución, almacenamiento y registros. Los créditos promocionales y las alertas de presupuesto ayudan a supervisar el gasto. |

### Despliegue y evolución

La pila `vdc-ranking` entrega la dirección `ApiUrl`. El juego la usa en [su configuración](../src/config.js) y la política de seguridad del sitio permite esa conexión en [las cabeceras de Amplify](../infra/amplify/custom-headers.yml). CORS admite el dominio del juego y el origen de desarrollo `http://localhost:8080`. La autorización de escritura depende del JWT.

**Ciclo de vida de los datos.** La plantilla define `DeletionPolicy: Delete` para la tabla. Eliminar la pila elimina también las puntuaciones. Antes de conservar un historial permanente convendría revisar esa política y preparar copias de seguridad.

Si los jugadores pudieran subir avatares o compartir repeticiones, un bucket S3 independiente permitiría gestionar esos archivos por separado. Hoy el arte del juego se publica junto con la aplicación.

## Evidencia en el repositorio

- [Cliente de Cognito](../src/auth/cognito-auth.js) y [conexión al ranking mundial](../src/data/world-ranking.js).
- [Reglas locales de puntuación](../src/data/score-rules.js) y [recursos de CloudFormation con la función Lambda](../infra/ranking.yml).
- [Pruebas del cliente](../tests/world-ranking.test.mjs), [pruebas de la función](../tests/ranking-lambda.test.mjs) e [historial de versiones](../CHANGELOG.md).
