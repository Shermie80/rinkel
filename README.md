# Rinkel

Bloc de notas de escritorio con interfaz oscura. Las notas se guardan en local como archivos Markdown, sin base de datos.

## Uso

```bash
npm install
npm run dev     # desarrollo con recarga en caliente
npm start       # compila y abre la app
npm run dist    # genera el instalador de Windows en release/
```

## Cómo se guardan las notas

Por defecto se guardan en `Documentos\Notas` (se puede cambiar en **Ajustes**):

```
Notas/
  Mi nota.md                  ← una nota = un archivo .md
  Trabajo/Reunión.md          ← las subcarpetas son las carpetas de la app
  .papelera/<id>.md           ← notas eliminadas (se borran a los 30 días)
  .historial/<id>/<fecha>.md  ← versiones anteriores (una cada 5 min de edición o con Ctrl+S)
```

Cada archivo empieza con un bloque de metadatos (frontmatter) con `id`, `title`, `tags`, `pinned`, `created` y `updated`. El resto es Markdown normal. Se puede editar con cualquier editor: la app vuelve a leer la carpeta cuando la ventana recupera el foco.

## Funciones

- Editor Markdown visual (títulos, listas, tareas, citas, código, enlaces) con menú flotante de formato
- Búsqueda sin distinguir acentos, filtro `#etiqueta` y búsqueda difusa si no hay coincidencias exactas
- Carpetas anidadas, etiquetas y notas fijadas
- Enlaces entre notas con `[[Título]]`, con autocompletado y lista de enlaces entrantes
- Historial de versiones con opción de restaurar
- Papelera con opción de deshacer
- Paleta de comandos (`Ctrl+K`) y atajos de teclado (`Ctrl+/`)
- Exportación a Markdown, texto, PDF y HTML
- Tema oscuro en grises; efecto acrylic nativo en Windows 11 y glass simulado en Windows 10

## Estructura

```
assets/               logo.png e icon.ico (ventana e instalador)
landing/              página web del proyecto (HTML/CSS estático, sin compilación)
electron/main.js      ventana, IPC, exportación
electron/store.js     lectura/escritura de notas en disco
electron/preload.js   API segura expuesta al renderer (window.api)
src/App.jsx           estado, guardado automático, atajos
src/components/       Sidebar, EditorPane, NoteEditor, CommandPalette, diálogos
src/lib/              búsqueda, utilidades de texto, extensión [[enlaces]]
```

### Diagnóstico (desarrollo)

`RINKEL_NOTES_DIR=<carpeta>` usa otra carpeta de notas sin cambiar la configuración. `RINKEL_SCREENSHOT=<archivo.png>` guarda una captura de la ventana y cierra la app.

## Landing

Abre `landing/index.html` en el navegador o sube la carpeta `landing/` a cualquier hosting estático (GitHub Pages, Netlify, Vercel). El enlace del botón de descarga se configura en la constante `DOWNLOAD_URL` de `landing/script.js`.
