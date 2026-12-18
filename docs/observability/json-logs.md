# Validación reproducible de logs JSON

Se conservan `SafeEvents` y los campos de Monolog. Cada solicitud que alcanza la API de Laravel genera un `http_request_completed`; una excepción reportable puede producir además `application_exception` con el mismo `request_id`. La respuesta incluye ese UUID nuevo en `X-Request-ID`, que también identifica la fila de `api_interactions`. No se utiliza el ID enviado por el cliente.

Los eventos contienen únicamente evento, UUID, método normalizado, nombre de ruta, estado y duración en milisegundos. INFO corresponde a 2xx/3xx, WARNING a 4xx y ERROR a 5xx. Las fechas son UTC; las excepciones incluyen solamente su clase y UUID. Se excluyen contraseñas, tokens, cookies, cuerpos, parámetros, IP, mensajes SQL y trazas. La auditoría SQL tiene su política de redacción propia y no se exporta completa.

## Ejecutar

Desde la raíz del repositorio, con Docker Compose y Python 3 disponibles:

```bash
bash scripts/observability/json-logs.sh --evidence /tmp/json-logs-evidence.json
```

El script genera credenciales sintéticas en un archivo temporal 0600, un proyecto `devops-obs-*`, puertos efímeros publicados en loopback y volúmenes propios. No lee `.env` ni utiliza GIPHY. Construye imágenes locales y monta dos rutas de prueba exclusivamente mediante `compose.observability-test.yaml`, con una segunda barrera `APP_ENV=testing`. Esas rutas no forman parte de las imágenes runtime. Un POST devuelve 200, una ruta inexistente devuelve 404 y una excepción de fixture devuelve 500.

El verificador inspecciona los streams separados de `docker logs`: los eventos de aplicación deben encontrarse en stderr, sin decoraciones de FPM. Parsea las líneas seleccionadas completas y valida campos, UTC, niveles, duración finita no negativa, UUID únicos y exactamente una finalización por solicitud. Contrasta respuesta, SQL y evento; exige una excepción sanitizada correlacionada. Los diagnósticos de arranque no están sujetos al contrato JSON.

Reutiliza la regresión 413 anterior a Laravel: access log seguro de Nginx, sin UUID Laravel, sin cambios en las métricas de aplicación, y sin su centinela en los streams de todos los servicios ni en los archivos regulares inspeccionados. También comprueba que los marcadores de query, autorización, cookies, cuerpo, ruta, ID del cliente y mensaje de excepción no aparecen en los logs de Compose.

El `trap` elimina contenedores, redes, volúmenes y archivo de credenciales del proyecto temporal, incluso si falla la validación; no modifica proyectos preexistentes. Las imágenes locales y la caché de build permanecen disponibles. La misma validación se ejecuta al final de `bash scripts/ci/check-observability.sh`, exigido por `CI Required`. Las suites existentes de `ObservabilityTest` verifican el contrato también a nivel de aplicación.

## Buscar una solicitud

Con el UUID obtenido de `X-Request-ID`, en el proyecto operativo correspondiente:

```bash
request_id=be76764c-b6a8-4dce-8f50-720ba329e182
docker compose logs --no-color --no-log-prefix app |
  jq -R --arg id "$request_id" 'fromjson? | select(.context.request_id == $id)'
```

El resultado puede incluir finalización y excepción sanitizada. Para buscar la auditoría, consultar `api_interactions.request_id` con ese UUID; el helper de la demostración devuelve solo UUID y estado, sin datos personales.

Un evento de aplicación tiene `channel: "http"`, `message`, `context`, `level_name` y `datetime`. El access log de Nginx tiene solo `source: "nginx"`, `status` y `duration_seconds`; no incluye UUID y no permite correlacionar una solicitud individual. Un 413 rechazado por Nginx deja ese access log aunque nunca llegue a Laravel. La [guía de privacidad de Nginx](README.md#errores-nativos-de-nginx-privacidad-y-diagnóstico) explica el detalle diagnóstico que se omite deliberadamente.

## Rotación y límites

El Compose principal configura para `app` y `nginx` el driver Docker `json-file`, `max-size: 10m` y `max-file: "3"`, igual que Oracle. Se inspecciona la configuración efectiva de ambos contenedores. Los contenedores existentes requieren recreación para aplicar la política. Es retención por tamaño, sin garantía de conservación durante un número de días.

`docker compose logs` permite consultar los streams de ese proyecto; no equivale a un sistema centralizado. La centralización y la auditoría de acceso a logs recomendadas por la bibliografía siguen fuera del alcance. No se incorporan Loki, Elasticsearch, SIEM ni tracing distribuido. Los límites de instrumentación ante fallos de almacenamiento/proceso/host siguen vigentes.

## Evidencia ejecutada

El [reporte sanitizado](evidence/json-logs.json), generado el 18 de diciembre de 2026, conserva los tres eventos reales INFO/WARNING/ERROR, las tres correlaciones respuesta/auditoría, la excepción sanitizada, el access log 413 y el resultado del parseo. No contiene credenciales ni cuerpos de solicitudes/respuestas. La ejecución terminó con código 0 y eliminó su proyecto temporal. No se publicó ninguna imagen ni se desplegó.

Comprobaciones locales posteriores, todas con código 0:

| Comando | Resultado |
|---|---|
| `bash scripts/ci/check.sh quality` | Pint: 129 archivos; OpenAPI: 6 pruebas, 328 aserciones; publicador: 7 pruebas. |
| `bash scripts/ci/check.sh sqlite` | 79 pruebas, 2780 aserciones, incluyendo observabilidad existente. |
| `bash scripts/ci/check-observability.sh` | Compose base, promtool, seguridad, concurrencia de cuatro workers, reinicio/recreación, fallos SQLite, Grafana, 413 y nueva validación JSON completos. |

La [salida seleccionada](evidence/json-logs-checks.txt) conserva resultados sanitizados de los checks. No se reprodujo ningún fallo de la implementación de logging, por lo que no se modificaron `SafeEvents`, el esquema, las excepciones ni la configuración FPM/Nginx existente.
