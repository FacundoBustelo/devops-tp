# Publicación y descarga desde Docker Hub

Fecha: 18 de diciembre de 2026. Esta verificación ejecuta el plan aprobado de publicación; no realiza un despliegue.

## Preparación y trazabilidad

Conventional Commits está integrado mediante el [PR #7](https://github.com/FacundoBustelo/devops-tp/pull/7). El commit de `main` elegido es `f48a9380c743aa90e00563e4de65de4756b10702`. Su árbol Git `a4f8305f7c0bfcf0fa484682c614a1f4f96174bf` coincide exactamente con el head del PR, `f190f92de9e636a9fd7130802881b0d6b19a11ef`, cuyo [CI completo fue exitoso](https://github.com/FacundoBustelo/devops-tp/actions/runs/50311144197). El workflow CI se dispara por PR o por invocación de Release; no hay un trigger independiente de push a main. Release vuelve a ejecutar CI sobre el commit etiquetado.

Se consultaron los tags GitHub y Docker Hub: existían `1.0.0` y `1.1.0`; `1.1.1` estaba libre en ambos repositorios. Se creó y subió el tag **anotado** [`v1.1.1`](https://github.com/FacundoBustelo/devops-tp/tree/v1.1.1) sobre ese commit. No se creó `latest`.

Los repositorios [facubus/devops-tp-php](https://hub.docker.com/r/facubus/devops-tp-php) y [facubus/devops-tp-nginx](https://hub.docker.com/r/facubus/devops-tp-nginx) existen y son públicos. Las variables de Actions son `DOCKERHUB_NAMESPACE=facubus` y `DOCKERHUB_USERNAME=facubus`; se comprobó la existencia del secreto `DOCKERHUB_TOKEN` sin leerlo ni imprimirlo. La autenticación y escritura se verifican mediante el propio workflow.

**Pendiente administrativo:** la API pública devuelve `immutable_tags_settings.enabled=false` en ambos repositorios. Esta sesión no dispone de credenciales administrativas de Docker Hub para habilitarlo. Los preflights y la serialización del workflow están activos; no impiden por sí solos que un escritor externo sobrescriba un tag. Habilitar inmutabilidad en ambos repositorios desde la configuración de Docker Hub.

## Preparación local

Pasaron las **7 pruebas** de protecciones del publicador. Se ejecutó `release-images.sh` desde un worktree temporal de `main`, con `RELEASE_TAG=v1.1.1`, sin autenticar ni publicar. Ambos targets finales superaron plataforma `linux/amd64`, etiquetas OCI, inicialización con código 0, salud de MySQL/app/Nginx, acceso runtime y HTTP 200 en `/up`, `/docs`, especificación y cuatro assets. El proyecto efímero y sus volúmenes se eliminaron al terminar.

No se comprobó ningún fallo que requiriera modificar `release.yml`, el publicador, Dockerfile o los contratos de la aplicación. La construcción local es una comprobación preparatoria; Release construye y prueba sus propias imágenes una vez antes de publicar esas mismas imágenes.

## Publicación real

[Release v1.1.1](https://github.com/FacundoBustelo/devops-tp/actions/runs/50314627550): **exitosa**. Validación del tag, Quality, PHPUnit SQLite/MySQL, Observability y CI Required aprobaron antes del job de publicación. El [job Test and publish images](https://github.com/FacundoBustelo/devops-tp/actions/runs/50314627550/job/155204311492) aprobó construcción/pruebas, login, recheck/push y logout. Ambos pushes terminaron el 18 de diciembre de 2026 a las 14:30:16 UTC. No hubo publicación parcial ni reintentos.

| Imagen | Digest publicado en Actions y confirmado en Docker Hub |
|---|---|
| `facubus/devops-tp-php:1.1.1` | `sha256:8f262a0a4e016e990e021a22d934b53de3c61d7b4a5a63b48cbcb1cba26885c8` |
| `facubus/devops-tp-nginx:1.1.1` | `sha256:2f1c82b4e691b458713a5edc9d239b255a88839c05edd2e8ec8e770b1e7655dd` |

El [JSON del publicador](evidence/v1.1.1-images.json), extraído de los logs reales de Actions, conserva versión, SHA, IDs probados, plataforma y digests. La API pública de Docker Hub confirmó que los dos tags `1.1.1` apuntan a esos mismos digests y a `linux/amd64`. `push-images.py` escribe esos datos también en `GITHUB_STEP_SUMMARY`; se verificaron el código ejecutado y su resultado exitoso. La API Check Runs devolvió `output.summary=null` y la página pública no expuso el contenido del step summary: la comparación directa se hizo con los logs, no con una lectura visual del resumen.

## Ejecución real de las imágenes descargadas

El comprobador finalizó con **código 0**, usando el proyecto exclusivo `devops-pull-tmp-agaybgr87y`. La descarga anónima se hizo por ambos digests con un Docker config vacío. Los IDs descargados coincidieron con los IDs que probó Actions; las etiquetas OCI indicaron versión `1.1.1` y revisión `f48a9380c743aa90e00563e4de65de4756b10702` en ambas imágenes.

| Comprobación | Resultado real |
|---|---|
| Plataforma y trazabilidad | Ambas imágenes `linux/amd64`, digest, ID y etiquetas OCI coincidentes |
| Inicialización | Contenedor init terminó con código 0 en volúmenes nuevos |
| Salud | MySQL, app y Nginx saludables |
| Runtime | MySQL 8.4.11, cuenta `prex_ci@%`, base `prex_ci`, directorios escribibles |
| HTTP | 200 en `/up`, `/docs`, `/docs/openapi.json` y cuatro assets CSS/PNG/JS |
| Integridad HTTP | OpenAPI idéntico al versionado y assets idénticos al paquete del runtime |
| Limpieza | Eliminados los cuatro contenedores, dos redes y dos volúmenes temporales |

Se conserva un [extracto del resultado](evidence/v1.1.1-pull.txt). Los logs completos locales quedaron en `/tmp/devops-release-v1.1.1-build.log`, `/tmp/devops-release-v1.1.1-actions.log` y `/tmp/devops-release-v1.1.1-pull.log`. Los dos servicios locales preexistentes `dashboard-php` y `dashboard-websocket` continuaron en ejecución. No se reconstruyeron las imágenes durante la demostración de descarga ni se modificó un despliegue.

También aprobaron la sintaxis Bash del comprobador, actionlint sobre ambos workflows y `git diff --check`.

## Reproducción de la descarga

`scripts/ci/verify-published-images.sh` acepta el JSON emitido en los logs de `push-images.py`. Comprueba nombres, versión y revisión; descarga ambas referencias `repositorio@sha256:…` con un Docker config temporal vacío; valida digest, ID probado, plataforma y etiquetas OCI. Arranca MySQL y las imágenes descargadas con `--no-build --pull never`, usando un proyecto exclusivo, credenciales nuevas y puertos loopback aleatorios. Verifica init, salud, runtime, `/up`, `/docs`, OpenAPI y assets. La limpieza elimina únicamente su proyecto temporal y sus volúmenes.

```bash
RELEASE_METADATA="$PWD/docs/cicd/evidence/v1.1.1-images.json" \
RELEASE_TAG=v1.1.1 \
RELEASE_REVISION=f48a9380c743aa90e00563e4de65de4756b10702 \
  bash scripts/ci/verify-published-images.sh
```

El checkout debe contener la especificación OpenAPI de la versión verificada. El JSON debe proceder del workflow, con los campos `version`, `revision` e `images` (`image`, `id`, `platform`, `digest`). Los IDs de configuración locales de la preparación no sustituyen los digests publicados.

## Explicación para la defensa

- **Build:** transforma Dockerfile y código en imágenes locales. Release construye cada target una vez y prueba esas imágenes.
- **Push:** sube las imágenes probadas al registro. El publicador compara sus IDs inmediatamente antes del push y registra los digests devueltos; no reconstruye.
- **Pull:** descarga el contenido publicado. La demostración usa el digest registrado en Actions y no depende de que el tag siga apuntando al mismo contenido.
- **Secreto:** GitHub entrega `DOCKERHUB_TOKEN` únicamente al paso de login mediante variable de entorno y stdin. El workflow usa un Docker config temporal y hace logout. El token no se incluye en el repositorio, argumentos del login ni evidencias.
- **Bloqueo por CI:** `publish` depende de validación y CI. Quality, PHPUnit SQLite/MySQL y Observability deben aprobar el gate. Oracle y Conventional Commits son exclusivos de PR y se omiten explícitamente al reutilizar CI desde Release; Conventional Commits ya fue comprobado antes del merge.
- **Trazabilidad:** tag anotado → SHA completo → etiquetas OCI de versión/revisión → IDs de las imágenes probadas → digests publicados → descarga por esos mismos digests. Una publicación parcial falla y requiere una versión nueva; no se reutiliza ni sobrescribe la versión fallida.
- **Alcance:** publicar demuestra disponibilidad en el registro; ejecutar temporalmente las imágenes descargadas demuestra que arrancan. Esto no acredita un despliegue en Oracle ni cambia su entorno.
