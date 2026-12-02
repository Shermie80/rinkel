// Almacenamiento de notas: un archivo .md por nota, con metadatos en frontmatter.
//
//   <carpeta de notas>/
//     Mi nota.md                 ← nota en la raíz
//     Trabajo/Reunión.md         ← las subcarpetas son carpetas de la app
//     .papelera/<id>.md          ← notas eliminadas (se purgan a los 30 días)
//     .historial/<id>/<fecha>.md ← versiones anteriores de cada nota
//
// Las carpetas que empiezan por "." se ignoran al listar notas.

const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const TRASH = '.papelera';
const HISTORY = '.historial';
const TRASH_DAYS = 30;
const HISTORY_INTERVAL_MS = 5 * 60 * 1000;
const HISTORY_MAX = 100;
const DEFAULT_TITLE = 'Sin título';

let root = null;
const index = new Map(); // id -> ruta relativa (nativa) del .md
const locks = new Map(); // id -> promesa, serializa operaciones por nota

// ---------- utilidades ----------

function setRoot(dir) {
  root = path.resolve(dir);
  index.clear();
}

function getRoot() {
  return root;
}

function safeJoin(rel = '') {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('Ruta fuera de la carpeta de notas');
  return abs;
}

const toPosix = (p) => p.split(path.sep).join('/');
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const isValidId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);

function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  locks.set(key, next);
  next
    .finally(() => {
      if (locks.get(key) === next) locks.delete(key);
    })
    .catch(() => {}); // el error lo recibe quien llamó, vía `next`
  return next;
}

function sanitizeFileName(title) {
  let name = String(title || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim();
  if (!name) name = DEFAULT_TITLE;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name += '_';
  return name;
}

function sanitizeFolder(folder) {
  return String(folder || '')
    .split(/[\\/]+/)
    .map((part) => sanitizeFileName(part))
    .filter((part) => part && part !== DEFAULT_TITLE && !part.startsWith('.'))
    .join('/');
}

async function exists(abs) {
  try {
    await fs.access(abs);
    return true;
  } catch {
    return false;
  }
}

async function uniquePath(dir, base, exceptAbs) {
  for (let i = 1; i < 1000; i++) {
    const candidate = path.join(dir, i === 1 ? `${base}.md` : `${base} (${i}).md`);
    if (exceptAbs && samePath(candidate, exceptAbs)) return candidate;
    if (!(await exists(candidate))) return candidate;
  }
  return path.join(dir, `${base} ${Date.now()}.md`);
}

async function writeAtomic(abs, text) {
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  await fs.rename(tmp, abs);
}

// ---------- frontmatter ----------

const META_ORDER = ['id', 'title', 'tags', 'pinned', 'created', 'updated', 'originalFolder', 'deletedAt'];

function parse(raw) {
  const meta = {};
  let body = raw.replace(/^﻿/, '');
  const m = body.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/);
  if (m) {
    body = body.slice(m[0].length);
    for (const line of m[1].split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i < 1) continue;
      const key = line.slice(0, i).trim();
      const value = line.slice(i + 1).trim();
      try {
        meta[key] = JSON.parse(value);
      } catch {
        meta[key] = value.replace(/^['"]|['"]$/g, '');
      }
    }
  }
  return { meta, body };
}

function serialize(meta, body) {
  const lines = META_ORDER.filter((k) => meta[k] !== undefined && meta[k] !== null).map(
    (k) => `${k}: ${JSON.stringify(meta[k])}`
  );
  return `---\n${lines.join('\n')}\n---\n${body || ''}`;
}

function normalizeTags(tags) {
  if (typeof tags === 'string') tags = tags.replace(/^\[|\]$/g, '').split(',');
  if (!Array.isArray(tags)) return [];
  const out = [];
  for (const t of tags) {
    const tag = String(t).trim().replace(/^#/, '').replace(/^['"]|['"]$/g, '').toLowerCase();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

const pathId = (rel) => 'f' + crypto.createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 15);

// ---------- lectura ----------

async function walk(relDir, files, folders) {
  let entries;
  try {
    entries = await fs.readdir(safeJoin(relDir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const rel = relDir ? path.join(relDir, e.name) : e.name;
    if (e.isDirectory()) {
      folders.push(toPosix(rel));
      await walk(rel, files, folders);
    } else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
      files.push(rel);
    }
  }
}

async function readNoteFile(rel) {
  const abs = safeJoin(rel);
  const [raw, stat] = await Promise.all([fs.readFile(abs, 'utf8'), fs.stat(abs)]);
  const { meta, body } = parse(raw);
  const dir = path.dirname(rel);
  return {
    id: isValidId(meta.id) ? meta.id : pathId(rel),
    title: meta.title ? String(meta.title) : path.basename(rel, path.extname(rel)),
    tags: normalizeTags(meta.tags),
    pinned: meta.pinned === true || meta.pinned === 'true',
    created: meta.created || stat.birthtime.toISOString(),
    updated: meta.updated || stat.mtime.toISOString(),
    folder: dir === '.' ? '' : toPosix(dir),
    content: body,
  };
}

async function listAll() {
  await fs.mkdir(root, { recursive: true });
  const files = [];
  const folders = [];
  await walk('', files, folders);
  index.clear();
  const notes = [];
  for (const rel of files) {
    try {
      const note = await readNoteFile(rel);
      if (index.has(note.id)) note.id = pathId(rel); // archivo duplicado con el mismo id
      index.set(note.id, rel);
      notes.push(note);
    } catch (err) {
      console.error('No se pudo leer', rel, err.message);
    }
  }
  folders.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
  return { notes, folders, notesDir: root };
}

// ---------- historial ----------

const historyDir = (id) => safeJoin(path.join(HISTORY, id));

async function snapshot(id, meta, body, force = false) {
  const dir = historyDir(id);
  await fs.mkdir(dir, { recursive: true });
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  const last = files[files.length - 1];
  if (!force && last) {
    const lastTime = fileNameToDate(last);
    if (lastTime && Date.now() - lastTime.getTime() < HISTORY_INTERVAL_MS) return;
  }
  if (last) {
    try {
      const prev = parse(await fs.readFile(path.join(dir, last), 'utf8'));
      if (prev.body === body && prev.meta.title === meta.title) return; // sin cambios
    } catch {}
  }
  const name = new Date().toISOString().replace(/[:.]/g, '-') + '.md';
  await fs.writeFile(path.join(dir, name), serialize({ id, title: meta.title, tags: meta.tags }, body), 'utf8');
  const excess = files.length + 1 - HISTORY_MAX;
  for (let i = 0; i < excess; i++) await fs.unlink(path.join(dir, files[i])).catch(() => {});
}

function fileNameToDate(file) {
  const m = file.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.md$/);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}

async function listHistory(id) {
  if (!isValidId(id)) return [];
  const dir = historyDir(id);
  let files = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  files.sort().reverse();
  const out = [];
  for (const file of files) {
    try {
      const { meta, body } = parse(await fs.readFile(path.join(dir, file), 'utf8'));
      out.push({
        file,
        date: (fileNameToDate(file) || new Date()).toISOString(),
        title: meta.title || DEFAULT_TITLE,
        content: body,
      });
    } catch {}
  }
  return out;
}

// ---------- escritura ----------

function saveNote(id, data) {
  return withLock(id, async () => {
    const rel = index.get(id);
    if (!rel) throw new Error('La nota ya no existe');
    const abs = safeJoin(rel);

    let created;
    try {
      created = parse(await fs.readFile(abs, 'utf8')).meta.created;
    } catch {}

    const folder = sanitizeFolder(data.folder);
    const targetDir = safeJoin(folder);
    await fs.mkdir(targetDir, { recursive: true });
    const base = sanitizeFileName(data.title);
    let target = path.join(targetDir, `${base}.md`);
    if (!samePath(target, abs)) target = await uniquePath(targetDir, base, abs);

    const meta = {
      id,
      title: String(data.title || '').trim() || DEFAULT_TITLE,
      tags: normalizeTags(data.tags),
      pinned: !!data.pinned,
      created: created || new Date().toISOString(),
      updated: new Date().toISOString(),
    };
    const body = String(data.content ?? '');

    await writeAtomic(samePath(target, abs) ? abs : target, serialize(meta, body));
    if (!samePath(target, abs)) await fs.unlink(abs).catch(() => {});
    else if (target !== abs) await fs.rename(abs, target).catch(() => {}); // solo cambia mayúsculas

    index.set(id, path.relative(root, target));
    await snapshot(id, meta, body, !!data.forceSnapshot).catch((e) => console.error('historial', e.message));

    return { id, title: meta.title, tags: meta.tags, pinned: meta.pinned, created: meta.created, updated: meta.updated, folder };
  });
}

async function createNote({ folder = '', title = DEFAULT_TITLE, content = '', tags = [] } = {}) {
  const id = crypto.randomUUID();
  const cleanFolder = sanitizeFolder(folder);
  const dir = safeJoin(cleanFolder);
  const target = await uniquePath(dir, sanitizeFileName(title));
  const now = new Date().toISOString();
  const meta = { id, title, tags: normalizeTags(tags), pinned: false, created: now, updated: now };
  await writeAtomic(target, serialize(meta, content));
  index.set(id, path.relative(root, target));
  return { ...meta, folder: cleanFolder, content };
}

// ---------- papelera ----------

const trashFile = (id) => safeJoin(path.join(TRASH, `${id}.md`));

function deleteNote(id) {
  return withLock(id, async () => {
    const rel = index.get(id);
    if (!rel) return;
    const abs = safeJoin(rel);
    const { meta, body } = parse(await fs.readFile(abs, 'utf8'));
    const dir = path.dirname(rel);
    const trashed = {
      ...meta,
      id,
      title: meta.title || path.basename(rel, '.md'),
      originalFolder: dir === '.' ? '' : toPosix(dir),
      deletedAt: new Date().toISOString(),
    };
    await writeAtomic(trashFile(id), serialize(trashed, body));
    await fs.unlink(abs);
    index.delete(id);
  });
}

async function listTrash() {
  const dir = safeJoin(TRASH);
  let files = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  const limit = Date.now() - TRASH_DAYS * 24 * 3600 * 1000;
  const out = [];
  for (const file of files) {
    const id = file.slice(0, -3);
    try {
      const { meta, body } = parse(await fs.readFile(path.join(dir, file), 'utf8'));
      const deletedAt = meta.deletedAt || new Date().toISOString();
      if (new Date(deletedAt).getTime() < limit) {
        await deleteForever(id);
        continue;
      }
      out.push({
        id,
        title: meta.title || DEFAULT_TITLE,
        tags: normalizeTags(meta.tags),
        folder: meta.originalFolder || '',
        deletedAt,
        updated: meta.updated || deletedAt,
        content: body,
      });
    } catch {}
  }
  out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return out;
}

function restoreNote(id) {
  if (!isValidId(id)) throw new Error('id inválido');
  return withLock(id, async () => {
    const src = trashFile(id);
    const { meta, body } = parse(await fs.readFile(src, 'utf8'));
    const folder = sanitizeFolder(meta.originalFolder);
    const target = await uniquePath(safeJoin(folder), sanitizeFileName(meta.title));
    const clean = { ...meta, id, originalFolder: undefined, deletedAt: undefined };
    await writeAtomic(target, serialize(clean, body));
    await fs.unlink(src);
    index.set(id, path.relative(root, target));
    return readNoteFile(path.relative(root, target)).then((n) => ({ ...n, id }));
  });
}

async function deleteForever(id) {
  if (!isValidId(id)) return;
  await fs.unlink(trashFile(id)).catch(() => {});
  await fs.rm(historyDir(id), { recursive: true, force: true }).catch(() => {});
}

async function emptyTrash() {
  const items = await listTrash();
  for (const item of items) await deleteForever(item.id);
}

// ---------- carpetas ----------

async function createFolder(folder) {
  const clean = sanitizeFolder(folder);
  if (!clean) throw new Error('Nombre de carpeta inválido');
  await fs.mkdir(safeJoin(clean), { recursive: true });
  return clean;
}

async function renameFolder(folder, newName) {
  const from = sanitizeFolder(folder);
  const parent = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  const to = sanitizeFolder(parent ? `${parent}/${newName}` : newName);
  if (!from || !to) throw new Error('Nombre de carpeta inválido');
  if (samePath(safeJoin(from), safeJoin(to)) && from === to) return to;
  if (!samePath(safeJoin(from), safeJoin(to)) && (await exists(safeJoin(to)))) throw new Error('Ya existe una carpeta con ese nombre');
  await fs.rename(safeJoin(from), safeJoin(to));
  return to;
}

async function deleteFolder(folder) {
  const clean = sanitizeFolder(folder);
  if (!clean) throw new Error('Carpeta inválida');
  const prefix = clean.toLowerCase() + '/';
  for (const [id, rel] of [...index.entries()]) {
    const f = toPosix(rel).toLowerCase();
    if (f.startsWith(prefix)) await deleteNote(id);
  }
  // Borra solo los directorios que quedaron vacíos: nunca archivos ajenos a la app.
  const removeEmpty = async (abs) => {
    for (const e of await fs.readdir(abs, { withFileTypes: true })) {
      if (e.isDirectory()) await removeEmpty(path.join(abs, e.name));
    }
    if ((await fs.readdir(abs)).length === 0) await fs.rmdir(abs);
  };
  await removeEmpty(safeJoin(clean)).catch(() => {});
  return { kept: await exists(safeJoin(clean)) };
}

// ---------- nota de bienvenida ----------

const WELCOME = `# Hola 👋

**Rinkel** guarda cada nota como un archivo \`.md\` en tu carpeta de notas. Puedes abrirlas con cualquier editor, sincronizarlas con Drive o Dropbox o hacer copias de seguridad copiando la carpeta.

## Lo básico

- [x] Escribe en Markdown y se formatea al instante: \`# título\`, \`**negrita**\`, \`- lista\`, \`[ ] tarea\`
- [ ] Enlaza notas escribiendo \`[[\` y eligiendo una nota (Ctrl + clic para abrirla)
- [ ] Organiza con carpetas, etiquetas y notas fijadas
- [ ] Recupera versiones anteriores desde el historial

## Atajos

| Atajo | Acción |
| --- | --- |
| Ctrl + K | Paleta de comandos |
| Ctrl + N | Nueva nota |
| Ctrl + F | Buscar |
| Ctrl + Shift + D | Fijar nota |
| Ctrl + H | Historial |
| Ctrl + / | Todos los atajos |

> Consejo: en el buscador escribe \`#etiqueta\` para filtrar por etiqueta.
`;

async function ensureWelcome() {
  await fs.mkdir(root, { recursive: true });
  const entries = await fs.readdir(root);
  if (entries.some((e) => !e.startsWith('.'))) return;
  await createNote({ title: 'Bienvenido a Rinkel', content: WELCOME, tags: ['inicio'] });
}

module.exports = {
  setRoot,
  getRoot,
  listAll,
  saveNote,
  createNote,
  deleteNote,
  listTrash,
  restoreNote,
  deleteForever,
  emptyTrash,
  listHistory,
  createFolder,
  renameFolder,
  deleteFolder,
  ensureWelcome,
};
