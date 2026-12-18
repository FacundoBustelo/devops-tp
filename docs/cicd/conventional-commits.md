# Conventional Commits: implementación y evidencia

Fecha: 18 de diciembre de 2026. Base local: `4cfe9c5` en `main`. El historial existente no se modificó. Se conservaron los archivos de `docs/presentacion/` y el cambio previo del usuario en `.gitignore`.

## Implementación

`package.json` y `package-lock.json` fijan `@commitlint/cli` y `@commitlint/config-conventional` en **21.3.0**. `commitlint.config.cjs` limita el encabezado a 72 caracteres, permite los once tipos acordados, desactiva las excepciones automáticas y acepta mayúsculas en la descripción. Se admiten `!` y `BREAKING CHANGE` por separado o juntos. Atomicidad e imperativo quedan en revisión humana. Referencias: [configuración de commitlint](https://commitlint.js.org/reference/configuration.html) y [reglas](https://commitlint.js.org/reference/rules).

El job **Conventional Commits** usa Node.js 22, `npm ci`, permisos `contents: read`, checkout sin credenciales persistidas y ninguna referencia a secretos. Valida `base.sha..head.sha` del evento: se incluyen todos los commits propios, incluso merges, y se excluye el historial alcanzable desde la base. El checkout del head evita el merge sintético de Actions. El título entra por variable de entorno y stdin, sin interpolación de código. Los eventos `opened`, `synchronize`, `reopened` y `edited` están declarados sin filtros de archivos.

**CI Required** exige éxito de este job en PRs y su omisión al reutilizar CI desde una release. `release.yml` conserva su llamada a `ci.yml`; no se añadió validación del historial de releases. El SHA de `actions/setup-node` se comprobó contra el [tag oficial v4.4.0](https://api.github.com/repos/actions/setup-node/git/ref/tags/v4.4.0).

`npm run lint:commit` ejecuta `scripts/ci/lint-commits.mjs`: antes de delegar a commitlint, rechaza mensajes vacíos o compuestos solo por espacios y saltos de línea. En rangos lee los mensajes originales mediante Git e informa el SHA infractor, porque commitlint filtra los mensajes vacíos antes de aplicar sus reglas. También rechaza stdin vacío para títulos. El workflow utiliza este mismo comando.

## Resultados locales reales

Entorno: Node.js **22.22.3**, npm **10.9.8**. `npm ci --ignore-scripts` instaló 71 paquetes desde el lock; auditoría: cero vulnerabilidades. Las pruebas se ejecutaron fuera del sandbox porque este impedía iniciar los subprocesos de Node (`EPERM`). No se cambiaron las reglas para evitar esa restricción.

`npm run test:commits`: **4 grupos aprobados**, con estos casos:

| Comprobación | Resultado |
|---|---|
| `feat(auth): agregar login`, `docs: actualizar instrucciones`, descripción con mayúsculas y once tipos | Aceptados |
| `!`, `BREAKING CHANGE` y ambos juntos | Aceptados |
| Encabezado de 72 caracteres / 73 caracteres | Aceptado / rechazado |
| Sin tipo, tipo desconocido y descripción vacía | Rechazados |
| Mensaje vacío o solo con espacios y saltos de línea, por stdin y en commits reales | Rechazados; en rangos se informa el SHA, incluso con un commit válido posterior |
| Mensajes vacíos ya alcanzables desde la base | Excluidos del rango |
| Merges automáticos, revert automático, SemVer y fixup | Rechazados |
| Historia previa inválida y merge sintético, usando repositorio temporal | Excluidos del rango correcto; el merge sintético falla si se incluye deliberadamente |
| Título válido y commit intermedio inválido seguido de uno válido | El título pasa; el rango falla |
| Commits válidos y título inválido | El rango pasa; el título falla |
| Merge propio de main dentro de la rama del PR | Rechazado por su mensaje fuera del formato |
| Gate real de `CI Required` extraído del YAML | PR válido pasa; failure/cancelled/skipped de cada dependencia falla |
| Reutilización para release (evento push) | Pasa con calidad/matriz/observabilidad aprobadas y los dos jobs exclusivos de PR omitidos; resultados inesperados fallan |

Estas son simulaciones locales con Git y el CLI real; no constituyen evidencia de un PR ejecutado ni de un squash en GitHub. Las pruebas crean y borran únicamente repositorios temporales. Repetir con `npm ci` y `npm run test:commits`.

Comprobaciones adicionales aprobadas: los **7 tests** existentes de `python3 -B -m unittest discover -s tests/ci -v`; carga YAML de ambos workflows; **actionlint 1.7.12** sobre `ci.yml` y `release.yml`; y `git diff --check`. El binario de actionlint se descargó a `/tmp` y su SHA256 se verificó contra el valor documentado en la validación previa de CI (`8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8`). No se ejecutó la matriz Docker/PHP completa para este cambio en validación de mensajes.

## Configuración remota verificada

Verificación autenticada con permisos administrativos el 18 de diciembre de 2026. Se actualizó el [ruleset Protect main, id 25651922](https://github.com/FacundoBustelo/devops-tp/rules/25651922), conservando las prohibiciones de borrado y force push.

| Propiedad | Valor confirmado por la API |
|---|---|
| Enforcement / rama | `active` / `~DEFAULT_BRANCH` (`main`) |
| Pull Request obligatorio | Sí; conversaciones resueltas; cero aprobaciones mínimas |
| Check requerido | `CI Required`, integración GitHub Actions `15368` |
| Rama actualizada | `strict_required_status_checks_policy: true` |
| Bypass | `bypass_actors: []`; `current_user_can_bypass: never` |
| Métodos de merge | Solo squash, también en la regla de PR |
| Mensaje squash | `squash_merge_commit_title: PR_TITLE`, `squash_merge_commit_message: BLANK` |
| Protección clásica | HTTP 404 `Branch not protected`; la protección se aplica mediante el ruleset activo |

La consulta previa mostraba merge y rebase habilitados, sin PR obligatorio y sin actualización estricta. La configuración anterior se corrigió sin reemplazar el ruleset ni modificar el historial existente.

## Validación del PR en GitHub

Se publicó el [PR #7](https://github.com/FacundoBustelo/devops-tp/pull/7) desde `ci/conventional-commits`, con el commit inicial `a9d0c56` y el título `ci: validar Conventional Commits en pull requests`.

La [primera ejecución](https://github.com/FacundoBustelo/devops-tp/actions/runs/50307842519) aprobó Conventional Commits, Quality, Observability y las dos variantes de PHPUnit. Oracle detectó que su prueba existente del gate no suministraba la nueva variable `CONVENTIONAL_COMMITS`. El commit `3db9160` actualiza esa fixture con éxito para PR y omisión para release, conservando los casos negativos. Los **14 tests de Oracle** pasan localmente tras el ajuste. La [ejecución del ajuste](https://github.com/FacundoBustelo/devops-tp/actions/runs/50308723383) permite revisar el resultado remoto.

La descripción del PR registra los enlaces definitivos de Actions, el SHA de head, el fallo intencional por título inválido, el bloqueo del gate y la recuperación al restaurar el título. Ese registro se completa tras terminar las ejecuciones, sin necesitar otro commit que vuelva a disparar CI. Los casos de commits inválidos se verifican en repositorios temporales locales; no se publican commits inválidos.

No se crearán tags ni se publicarán imágenes o despliegues. La omisión de los jobs exclusivos de PR durante releases se verifica localmente; no se ejecutará una release para esta demostración.
