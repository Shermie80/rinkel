const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs/promises');
const store = require('./store');
const config = require('./config');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const EDITOR_BG = '#0e0e13';

// El material acrylic nativo de Electron solo existe en Windows 11 22H2 (build 22621) o superior.
function supportsAcrylic() {
  if (process.platform !== 'win32') return false;
  const build = parseInt(os.release().split('.')[2] || '0', 10);
  return build >= 22621;
}

let win = null;
let readyToClose = false;

function createWindow() {
  nativeTheme.themeSource = 'dark';
  const acrylic = supportsAcrylic();
  const cfg = config.get();
  const bounds = cfg.windowBounds || { width: 1240, height: 780 };

  win = new BrowserWindow({
    ...bounds,
    minWidth: 780,
    minHeight: 500,
    show: false,
    title: 'Rinkel',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    backgroundColor: acrylic ? '#00000000' : '#0b0b10',
    ...(acrylic ? { backgroundMaterial: 'acrylic' } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: EDITOR_BG, symbolColor: '#b4b4b8', height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  if (cfg.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  // Enlaces externos → navegador del sistema; nunca navegar dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    e.preventDefault();
  });

  win.webContents.session.setSpellCheckerLanguages(['es-ES', 'en-US']);

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    config.set({ maximized: win.isMaximized(), ...(win.isMaximized() ? {} : { windowBounds: win.getBounds() }) });
  };
  win.on('resize', debounce(saveBounds, 400));
  win.on('move', debounce(saveBounds, 400));
  win.on('focus', () => win.webContents.send('win:focus'));

  // Antes de cerrar, pide al renderer que guarde los cambios pendientes.
  win.on('close', (e) => {
    saveBounds();
    if (readyToClose) return;
    e.preventDefault();
    win.webContents.send('app:flush');
    setTimeout(() => {
      readyToClose = true;
      if (win && !win.isDestroyed()) win.close();
    }, 2500);
  });

  // Diagnóstico (solo desarrollo): RINKEL_SCREENSHOT=ruta.png captura la ventana y cierra la app.
  if (process.env.RINKEL_SCREENSHOT) {
    if (process.env.RINKEL_SIZE) {
      const [w, h] = process.env.RINKEL_SIZE.split('x').map(Number);
      win.unmaximize();
      win.setContentSize(w, h);
    }
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.level, e.message));
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (process.env.RINKEL_EVAL) await win.webContents.executeJavaScript(process.env.RINKEL_EVAL).catch((e) => console.log('eval error', e));
        setTimeout(async () => {
          const img = await win.webContents.capturePage();
          await fs.writeFile(process.env.RINKEL_SCREENSHOT, img.toPNG());
          readyToClose = true;
          app.quit();
        }, 1200);
      }, 1800);
    });
  }

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ---------- IPC ----------

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => fn(...args));
}

handle('app:info', () => ({
  acrylic: supportsAcrylic(),
  platform: process.platform,
  version: app.getVersion(),
  notesDir: store.getRoot(),
}));
ipcMain.on('app:close-ready', () => {
  readyToClose = true;
  if (win && !win.isDestroyed()) win.close();
});

handle('notes:list', () => store.listAll());
handle('notes:create', (opts) => store.createNote(opts));
handle('notes:save', (id, data) => store.saveNote(id, data));
handle('notes:delete', (id) => store.deleteNote(id));
handle('trash:list', () => store.listTrash());
handle('trash:restore', (id) => store.restoreNote(id));
handle('trash:delete', (id) => store.deleteForever(id));
handle('trash:empty', () => store.emptyTrash());
handle('history:list', (id) => store.listHistory(id));
handle('folders:create', (folder) => store.createFolder(folder));
handle('folders:rename', (folder, name) => store.renameFolder(folder, name));
handle('folders:delete', (folder) => store.deleteFolder(folder));

handle('dir:open', () => shell.openPath(store.getRoot()));
handle('dir:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Elegir carpeta de notas',
    defaultPath: store.getRoot(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  config.set({ notesDir: res.filePaths[0] });
  store.setRoot(res.filePaths[0]);
  await store.ensureWelcome();
  return res.filePaths[0];
});

handle('export:note', async ({ format, title, markdown, text, html }) => {
  const safe = String(title || 'nota').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'nota';
  const filters = {
    md: [{ name: 'Markdown', extensions: ['md'] }],
    txt: [{ name: 'Texto', extensions: ['txt'] }],
    pdf: [{ name: 'PDF', extensions: ['pdf'] }],
    html: [{ name: 'HTML', extensions: ['html'] }],
  }[format];
  if (!filters) throw new Error('Formato no soportado');
  const res = await dialog.showSaveDialog(win, {
    title: 'Exportar nota',
    defaultPath: path.join(app.getPath('documents'), `${safe}.${format}`),
    filters,
  });
  if (res.canceled || !res.filePath) return null;

  if (format === 'md') await fs.writeFile(res.filePath, `# ${title}\n\n${markdown}`, 'utf8');
  else if (format === 'txt') await fs.writeFile(res.filePath, `${title}\n\n${text}`, 'utf8');
  else {
    const doc = printableHtml(title, html);
    if (format === 'html') await fs.writeFile(res.filePath, doc, 'utf8');
    else await fs.writeFile(res.filePath, await renderPdf(doc));
  }
  return res.filePath;
});

handle('shell:show', (file) => shell.showItemInFolder(file));

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function printableHtml(title, body) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body{font:15px/1.65 "Segoe UI",system-ui,sans-serif;color:#1d1d24;max-width:760px;margin:40px auto;padding:0 32px}
  h1,h2,h3{line-height:1.25;margin:1.4em 0 .5em} h1.doc-title{font-size:30px;margin-top:0}
  code{font-family:Consolas,monospace;background:#f1f0f6;padding:1px 5px;border-radius:4px;font-size:.9em}
  pre{background:#f4f3f8;padding:14px 16px;border-radius:8px;overflow:auto} pre code{background:none;padding:0}
  blockquote{border-left:3px solid #9a9aa2;margin:1em 0;padding:.2em 1em;color:#555}
  a{color:#3f3f46} table{border-collapse:collapse} td,th{border:1px solid #ddd;padding:6px 10px}
  ul[data-type=taskList]{list-style:none;padding-left:4px} ul[data-type=taskList] li{display:flex;gap:8px}
  ul[data-type=taskList] li>label{flex:0 0 auto} hr{border:none;border-top:1px solid #ddd;margin:2em 0}
  .wikilink{color:#3f3f46}
</style></head><body><h1 class="doc-title">${escapeHtml(title)}</h1>${body}</body></html>`;
}

async function renderPdf(html) {
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await pdfWin.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.6, bottom: 0.6, left: 0.5, right: 0.5 },
    });
  } finally {
    pdfWin.destroy();
  }
}

// ---------- ciclo de vida ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.rinkel.app');
    store.setRoot(process.env.RINKEL_NOTES_DIR || config.get().notesDir);
    await store.ensureWelcome().catch((e) => console.error(e));
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
