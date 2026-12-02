import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SquarePen,
  FolderPlus,
  Pin,
  History,
  FileDown,
  Trash2,
  Search,
  Settings,
  Keyboard,
  FolderOpen,
  PanelLeft,
  Files,
} from 'lucide-react';
import Sidebar from './components/Sidebar.jsx';
import EditorPane, { EmptyPane, TrashPane } from './components/EditorPane.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import { HistoryModal, SettingsModal, ShortcutsModal } from './components/Dialogs.jsx';
import { PromptModal, ConfirmModal, Toasts, useToasts } from './components/ui.jsx';
import { searchNotes } from './lib/search.js';
import { fold, linksIn, preview } from './lib/text.js';

const SAVE_DELAY = 700;

function loadPref(key, fallback) {
  try {
    const v = localStorage.getItem(`rinkel.${key}`);
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}
function savePref(key, value) {
  try {
    localStorage.setItem(`rinkel.${key}`, JSON.stringify(value));
  } catch {}
}

export default function App() {
  const [info, setInfo] = useState({ acrylic: false, notesDir: '', version: '' });
  const [notes, setNotes] = useState([]);
  const [folders, setFolders] = useState([]);
  const [trash, setTrash] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setViewState] = useState({ type: 'all' });
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(() => loadPref('selected', null));
  const [selectedTrashId, setSelectedTrashId] = useState(null);
  const [focusTitle, setFocusTitle] = useState(0);
  const [rev, setRev] = useState(0);
  const [saveState, setSaveState] = useState('saved');
  const [modal, setModal] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(() => loadPref('sidebarHidden', false));
  const [sidebarWidth, setSidebarWidth] = useState(() => loadPref('sidebarWidth', 320));
  const [sortMode, setSortModeState] = useState(() => loadPref('sort', 'updated'));
  const { toasts, push: toast, remove: removeToast } = useToasts();

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const timers = useRef(new Map());
  const dirty = useRef(new Set());
  const editorRef = useRef(null);
  const searchRef = useRef(null);

  // ---------- carga ----------

  const reload = useCallback(async () => {
    const data = await window.api.listAll();
    setNotes(data.notes);
    setFolders(data.folders);
    setInfo((i) => ({ ...i, notesDir: data.notesDir }));
    return data;
  }, []);

  const reloadTrash = useCallback(async () => setTrash(await window.api.listTrash()), []);

  useEffect(() => {
    (async () => {
      setInfo(await window.api.appInfo());
      const data = await reload();
      await reloadTrash();
      setSelectedId((id) => {
        if (id && data.notes.some((n) => n.id === id)) return id;
        const sorted = [...data.notes].sort((a, b) => b.updated.localeCompare(a.updated));
        return sorted[0]?.id || null;
      });
      setLoaded(true);
    })();
  }, [reload, reloadTrash]);

  useEffect(() => savePref('selected', selectedId), [selectedId]);

  // Al volver a la ventana, relee la carpeta (por si se editó fuera de la app).
  useEffect(() => {
    return window.api.onFocus(async () => {
      if (dirty.current.size) return;
      const before = notesRef.current;
      const data = await reload();
      const sel = before.find((n) => n.id === selectedId);
      const now = data.notes.find((n) => n.id === selectedId);
      if (sel && now && sel.content !== now.content) setRev((r) => r + 1);
      if (sel && !now) setSelectedId(null);
    });
  }, [reload, selectedId]);

  // ---------- guardado ----------

  const persist = useCallback(
    async (id, extra = {}) => {
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      const n = notesRef.current.find((x) => x.id === id);
      if (!n) return;
      dirty.current.delete(id);
      setSaveState('saving');
      try {
        const res = await window.api.saveNote(id, {
          title: n.title,
          tags: n.tags,
          pinned: n.pinned,
          content: n.content,
          folder: n.folder,
          ...extra,
        });
        setNotes((prev) => prev.map((x) => (x.id === id ? { ...x, updated: res.updated, created: res.created, folder: res.folder } : x)));
        if (!dirty.current.size) setSaveState('saved');
      } catch (err) {
        console.error(err);
        setSaveState('error');
        toast(`No se pudo guardar: ${err.message}`, { type: 'error' });
      }
    },
    [toast]
  );

  const flushAll = useCallback(async () => {
    const ids = [...new Set([...timers.current.keys(), ...dirty.current])];
    await Promise.all(ids.map((id) => persist(id)));
  }, [persist]);

  const updateNote = useCallback(
    (id, patch, immediate = false) => {
      const next = notesRef.current.map((n) => (n.id === id ? { ...n, ...patch } : n));
      notesRef.current = next;
      setNotes(next);
      dirty.current.add(id);
      setSaveState('dirty');
      clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        setTimeout(() => persist(id), immediate ? 0 : SAVE_DELAY)
      );
    },
    [persist]
  );

  useEffect(() => {
    return window.api.onFlush(async () => {
      await flushAll().catch(() => {});
      window.api.closeReady();
    });
  }, [flushAll]);

  // ---------- derivados ----------

  const selected = notes.find((n) => n.id === selectedId) || null;
  const selectedTrash = trash.find((n) => n.id === selectedTrashId) || null;

  const tags = useMemo(() => {
    const map = new Map();
    for (const n of notes) for (const t of n.tags) map.set(t, (map.get(t) || 0) + 1);
    return [...map.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [notes]);
  const allTags = useMemo(() => tags.map((t) => t.tag), [tags]);

  const items = useMemo(() => {
    if (view.type === 'trash') {
      const pool = query.trim() ? searchNotes(trash, query) : trash.map((note) => ({ note, snippet: preview(note.content) }));
      return pool;
    }
    let pool = notes;
    if (view.type === 'pinned') pool = pool.filter((n) => n.pinned);
    if (view.type === 'folder') pool = pool.filter((n) => n.folder === view.value || n.folder.startsWith(view.value + '/'));
    if (view.type === 'tag') pool = pool.filter((n) => n.tags.includes(view.value));
    if (query.trim()) return searchNotes(pool, query);
    const cmp =
      sortMode === 'title'
        ? (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
        : sortMode === 'created'
          ? (a, b) => b.created.localeCompare(a.created)
          : (a, b) => b.updated.localeCompare(a.updated);
    return [...pool].sort((a, b) => b.pinned - a.pinned || cmp(a, b)).map((note) => ({ note, snippet: preview(note.content) }));
  }, [notes, trash, view, query, sortMode]);

  const titleIndex = useMemo(() => {
    const map = new Map();
    for (const n of notes) if (!map.has(fold(n.title))) map.set(fold(n.title), n);
    return map;
  }, [notes]);
  const titlesKey = useMemo(() => [...titleIndex.keys()].sort().join('\u0000'), [titleIndex]);

  const backlinks = useMemo(() => {
    if (!selected) return [];
    const key = fold(selected.title);
    return notes.filter((n) => n.id !== selected.id && linksIn(n.content).has(key));
  }, [notes, selected]);

  // ---------- acciones ----------

  const setView = useCallback((v) => {
    setViewState(v);
    if (v.type === 'trash') reloadTrash();
  }, [reloadTrash]);

  const setSortMode = (m) => {
    setSortModeState(m);
    savePref('sort', m);
  };

  const selectNote = useCallback(
    (id, opts = {}) => {
      if (view.type === 'trash') {
        setSelectedTrashId(id);
        return;
      }
      setSelectedId(id);
      if (opts.focus) setTimeout(() => editorRef.current?.commands.focus('end'), 30);
    },
    [view.type]
  );

  const createNote = useCallback(
    async (opts = {}) => {
      try {
        const folder = opts.folder ?? (view.type === 'folder' ? view.value : '');
        const tags = opts.tags ?? (view.type === 'tag' ? [view.value] : []);
        const note = await window.api.createNote({ folder, tags, title: opts.title || 'Sin título' });
        setNotes((prev) => [note, ...prev]);
        if (view.type === 'trash' || view.type === 'pinned') setViewState({ type: 'all' });
        setQuery('');
        setSelectedId(note.id);
        if (!opts.title) setFocusTitle((f) => f + 1);
        return note;
      } catch (err) {
        toast(`No se pudo crear la nota: ${err.message}`, { type: 'error' });
      }
    },
    [view, toast]
  );

  const openByTitle = useCallback(
    async (title) => {
      const existing = titleIndex.get(fold(title));
      if (view.type === 'trash') setViewState({ type: 'all' });
      if (existing) {
        setSelectedId(existing.id);
        return;
      }
      const note = await createNote({ title, folder: selected?.folder || '', tags: [] });
      if (note) toast(`Nota «${title}» creada`);
    },
    [titleIndex, createNote, selected, view.type, toast]
  );

  const neighbour = (id) => {
    const list = items.map((i) => i.note.id);
    const idx = list.indexOf(id);
    return list[idx + 1] || list[idx - 1] || null;
  };

  const deleteNote = useCallback(
    async (id = selectedId) => {
      const note = notesRef.current.find((n) => n.id === id);
      if (!note) return;
      if (timers.current.has(id) || dirty.current.has(id)) await persist(id);
      const next = neighbour(id);
      try {
        await window.api.deleteNote(id);
        setNotes((prev) => prev.filter((n) => n.id !== id));
        setSelectedId(next);
        reloadTrash();
        toast(`«${note.title || 'Sin título'}» se movió a la papelera`, {
          action: {
            label: 'Deshacer',
            onClick: async () => {
              const restored = await window.api.restoreNote(id);
              setNotes((prev) => [restored, ...prev]);
              setSelectedId(restored.id);
              reloadTrash();
            },
          },
          duration: 6000,
        });
      } catch (err) {
        toast(`No se pudo eliminar: ${err.message}`, { type: 'error' });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, items, persist, reloadTrash, toast]
  );

  const restoreNote = async (id) => {
    const restored = await window.api.restoreNote(id);
    setTrash((t) => t.filter((n) => n.id !== id));
    setNotes((prev) => [restored, ...prev]);
    await reload();
    setViewState({ type: 'all' });
    setSelectedId(restored.id);
    toast(`«${restored.title}» restaurada`);
  };

  const deleteForever = (id) => {
    const note = trash.find((n) => n.id === id);
    setModal({
      type: 'confirm',
      title: 'Eliminar para siempre',
      message: `«${note?.title}» y todo su historial se borrarán definitivamente. Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar',
      danger: true,
      onConfirm: async () => {
        await window.api.deleteForever(id);
        setTrash((t) => t.filter((n) => n.id !== id));
        setSelectedTrashId(null);
      },
    });
  };

  const emptyTrash = () =>
    setModal({
      type: 'confirm',
      title: 'Vaciar papelera',
      message: `Se eliminarán definitivamente ${trash.length} notas. Esta acción no se puede deshacer.`,
      confirmText: 'Vaciar papelera',
      danger: true,
      onConfirm: async () => {
        await window.api.emptyTrash();
        setTrash([]);
        setSelectedTrashId(null);
      },
    });

  const togglePin = useCallback(() => {
    if (!selected) return;
    updateNote(selected.id, { pinned: !selected.pinned }, true);
    toast(selected.pinned ? 'Nota desfijada' : 'Nota fijada');
  }, [selected, updateNote, toast]);

  const newFolder = useCallback(
    (parent = '', then) =>
      setModal({
        type: 'prompt',
        title: parent ? `Nueva subcarpeta en «${parent.split('/').pop()}»` : 'Nueva carpeta',
        placeholder: 'Nombre de la carpeta',
        confirmText: 'Crear',
        onSubmit: async (name) => {
          try {
            const created = await window.api.createFolder(parent ? `${parent}/${name}` : name);
            await reload();
            setViewState((v) => (then ? v : { type: 'folder', value: created }));
            then?.(created);
          } catch (err) {
            toast(err.message, { type: 'error' });
          }
        },
      }),
    [reload, toast]
  );

  const renameFolder = (folder) =>
    setModal({
      type: 'prompt',
      title: 'Renombrar carpeta',
      initial: folder.split('/').pop(),
      confirmText: 'Renombrar',
      onSubmit: async (name) => {
        try {
          await flushAll();
          const renamed = await window.api.renameFolder(folder, name);
          await reload();
          setViewState((v) => (v.type === 'folder' && v.value === folder ? { type: 'folder', value: renamed } : v));
        } catch (err) {
          toast(err.message, { type: 'error' });
        }
      },
    });

  const deleteFolder = (folder) => {
    const count = notes.filter((n) => n.folder === folder || n.folder.startsWith(folder + '/')).length;
    setModal({
      type: 'confirm',
      title: 'Eliminar carpeta',
      message: count
        ? `La carpeta «${folder.split('/').pop()}» y sus subcarpetas contienen ${count} ${count === 1 ? 'nota, que se moverá' : 'notas, que se moverán'} a la papelera.`
        : `¿Eliminar la carpeta vacía «${folder.split('/').pop()}»?`,
      confirmText: 'Eliminar',
      danger: true,
      onConfirm: async () => {
        try {
          await flushAll();
          const res = await window.api.deleteFolder(folder);
          await reload();
          await reloadTrash();
          setViewState({ type: 'all' });
          if (res.kept) toast('La carpeta contenía otros archivos y no se borró del disco');
        } catch (err) {
          toast(err.message, { type: 'error' });
        }
      },
    });
  };

  const exportNote = useCallback(
    async (format) => {
      if (!selected) return;
      const ed = editorRef.current;
      try {
        const file = await window.api.exportNote({
          format,
          title: selected.title || 'Sin título',
          markdown: selected.content,
          text: ed ? ed.getText({ blockSeparator: '\n\n' }) : selected.content,
          html: ed ? ed.getHTML() : '',
        });
        if (file)
          toast('Nota exportada', {
            action: { label: 'Mostrar', onClick: () => window.api.showInFolder(file) },
          });
      } catch (err) {
        toast(`Error al exportar: ${err.message}`, { type: 'error' });
      }
    },
    [selected, toast]
  );

  const restoreVersion = async (version) => {
    if (!selected) return;
    await persist(selected.id, { forceSnapshot: true });
    updateNote(selected.id, { title: version.title, content: version.content }, true);
    setRev((r) => r + 1);
    toast('Versión restaurada (la anterior quedó en el historial)');
  };

  const chooseDir = async () => {
    await flushAll();
    const dir = await window.api.chooseNotesDir();
    if (!dir) return;
    const data = await reload();
    await reloadTrash();
    setViewState({ type: 'all' });
    setSelectedId(data.notes[0]?.id || null);
    toast('Carpeta de notas cambiada');
  };

  const toggleSidebar = useCallback(() => {
    setSidebarHidden((h) => {
      savePref('sidebarHidden', !h);
      return !h;
    });
  }, []);

  const focusSearch = useCallback(() => {
    if (sidebarHidden) toggleSidebar();
    setTimeout(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    }, 20);
  }, [sidebarHidden, toggleSidebar]);

  const moveSelection = (dir) => {
    const list = items.map((i) => i.note.id);
    const current = view.type === 'trash' ? selectedTrashId : selectedId;
    const idx = list.indexOf(current);
    const next = list[Math.min(list.length - 1, Math.max(0, idx + dir))];
    if (next) selectNote(next);
    setTimeout(() => document.querySelector(`.note-item[data-id="${next}"]`)?.scrollIntoView({ block: 'nearest' }), 0);
  };

  // ---------- comandos y atajos ----------

  const commands = useMemo(
    () => [
      { label: 'Nueva nota', icon: SquarePen, shortcut: 'Ctrl+N', run: () => createNote() },
      { label: 'Nueva carpeta', icon: FolderPlus, shortcut: 'Ctrl+Shift+N', run: () => newFolder('') },
      { label: 'Buscar notas', icon: Search, shortcut: 'Ctrl+F', run: focusSearch },
      { label: selected?.pinned ? 'Desfijar nota' : 'Fijar nota', icon: Pin, shortcut: 'Ctrl+Shift+D', run: togglePin, hidden: !selected },
      { label: 'Historial de versiones', icon: History, shortcut: 'Ctrl+H', run: () => setModal({ type: 'history' }), hidden: !selected },
      { label: 'Exportar como Markdown', icon: FileDown, keywords: 'md descargar', run: () => exportNote('md'), hidden: !selected },
      { label: 'Exportar como PDF', icon: FileDown, keywords: 'imprimir descargar', run: () => exportNote('pdf'), hidden: !selected },
      { label: 'Exportar como texto', icon: FileDown, keywords: 'txt descargar', run: () => exportNote('txt'), hidden: !selected },
      { label: 'Exportar como HTML', icon: FileDown, keywords: 'web descargar', run: () => exportNote('html'), hidden: !selected },
      { label: 'Mover nota a la papelera', icon: Trash2, shortcut: 'Ctrl+Supr', keywords: 'eliminar borrar', run: () => deleteNote(), hidden: !selected },
      { label: 'Ver todas las notas', icon: Files, run: () => setView({ type: 'all' }) },
      { label: 'Ver notas fijadas', icon: Pin, run: () => setView({ type: 'pinned' }) },
      { label: 'Abrir papelera', icon: Trash2, run: () => setView({ type: 'trash' }) },
      { label: 'Vaciar papelera', icon: Trash2, run: emptyTrash, hidden: !trash.length },
      { label: 'Mostrar/ocultar barra lateral', icon: PanelLeft, shortcut: 'Ctrl+\\', run: toggleSidebar },
      { label: 'Abrir carpeta de notas en el Explorador', icon: FolderOpen, run: () => window.api.openNotesDir() },
      { label: 'Ajustes', icon: Settings, keywords: 'configuracion preferencias carpeta', run: () => setModal({ type: 'settings' }) },
      { label: 'Atajos de teclado', icon: Keyboard, shortcut: 'Ctrl+/', keywords: 'ayuda teclas', run: () => setModal({ type: 'shortcuts' }) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, trash.length, createNote, newFolder, focusSearch, togglePin, exportNote, deleteNote, toggleSidebar, setView]
  );

  const keyHandler = useRef();
  keyHandler.current = (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const blocking = modal || paletteOpen;

    if (ctrl && (key === 'k' || key === 'p') && !e.shiftKey) {
      e.preventDefault();
      if (!modal) setPaletteOpen((o) => !o);
      return;
    }
    if (blocking) return;

    if (ctrl && !e.shiftKey && key === 'n') {
      e.preventDefault();
      createNote();
    } else if (ctrl && e.shiftKey && key === 'n') {
      e.preventDefault();
      newFolder('');
    } else if (ctrl && !e.shiftKey && key === 'f') {
      e.preventDefault();
      focusSearch();
    } else if (ctrl && !e.shiftKey && key === 's') {
      e.preventDefault();
      if (selected) persist(selected.id, { forceSnapshot: true }).then(() => toast('Guardado · versión creada'));
    } else if (ctrl && e.shiftKey && key === 'd') {
      e.preventDefault();
      togglePin();
    } else if (ctrl && !e.shiftKey && key === 'h') {
      e.preventDefault();
      if (selected) setModal({ type: 'history' });
    } else if (ctrl && key === 'delete') {
      e.preventDefault();
      if (view.type === 'trash' && selectedTrash) deleteForever(selectedTrash.id);
      else if (selected) deleteNote();
    } else if (ctrl && (e.key === '\\' || e.code === 'Backslash' || e.code === 'IntlBackslash')) {
      e.preventDefault();
      toggleSidebar();
    } else if (ctrl && (e.key === '/' || e.code === 'Slash' || e.code === 'Digit7')) {
      e.preventDefault();
      setModal({ type: 'shortcuts' });
    } else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      moveSelection(e.key === 'ArrowDown' ? 1 : -1);
    }
  };

  useEffect(() => {
    const onKey = (e) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------- wiki links ----------

  const wikiRef = useRef();
  wikiRef.current = {
    exists: (t) => titleIndex.has(fold(t)),
    open: openByTitle,
    items: (q) => {
      const fq = fold(q.trim());
      const list = notesRef.current
        .filter((n) => n.id !== selectedId && (!fq || fold(n.title).includes(fq)))
        .sort((a, b) => (fold(a.title).startsWith(fq) ? 0 : 1) - (fold(b.title).startsWith(fq) ? 0 : 1) || b.updated.localeCompare(a.updated))
        .slice(0, 7)
        .map((n) => ({ title: n.title, folder: n.folder }));
      if (fq && !titleIndex.has(fq)) list.push({ title: q.trim(), create: true });
      return list;
    },
  };
  const wiki = useMemo(
    () => ({
      exists: (t) => wikiRef.current.exists(t),
      open: (t) => wikiRef.current.open(t),
      items: (q) => wikiRef.current.items(q),
    }),
    []
  );

  const onEditorReady = useCallback((ed) => {
    editorRef.current = ed;
  }, []);

  // ---------- redimensionar barra lateral ----------

  const startResize = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    let w = startW;
    const onMove = (ev) => {
      w = Math.min(520, Math.max(250, startW + ev.clientX - startX));
      setSidebarWidth(w);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.classList.remove('resizing');
      savePref('sidebarWidth', w);
    };
    document.body.classList.add('resizing');
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // ---------- render ----------

  useEffect(() => {
    document.documentElement.classList.toggle('acrylic', !!info.acrylic);
  }, [info.acrylic]);

  return (
    <div className="app" style={{ '--sidebar-w': `${sidebarWidth}px` }}>
      {!info.acrylic && <div className="aurora" aria-hidden />}

      {!sidebarHidden && (
        <>
          <Sidebar
            notes={notes}
            folders={folders}
            tags={tags}
            view={view}
            setView={setView}
            query={query}
            setQuery={setQuery}
            items={items}
            trashCount={trash.length}
            selectedId={view.type === 'trash' ? selectedTrashId : selectedId}
            onSelect={selectNote}
            onNew={() => createNote()}
            onNewFolder={newFolder}
            onRenameFolder={renameFolder}
            onDeleteFolder={deleteFolder}
            searchRef={searchRef}
            sortMode={sortMode}
            setSortMode={setSortMode}
            onOpenSettings={() => setModal({ type: 'settings' })}
            onOpenPalette={() => setPaletteOpen(true)}
            onCollapse={toggleSidebar}
          />
          <div className="resizer" onMouseDown={startResize} onDoubleClick={() => (setSidebarWidth(320), savePref('sidebarWidth', 320))} />
        </>
      )}

      {!loaded ? (
        <main className="pane" />
      ) : view.type === 'trash' ? (
        selectedTrash ? (
          <TrashPane
            note={selectedTrash}
            sidebarHidden={sidebarHidden}
            onShowSidebar={toggleSidebar}
            onRestore={restoreNote}
            onDeleteForever={deleteForever}
          />
        ) : (
          <main className="pane">
            <div className="pane-bar drag" />
            <div className="empty-state">
              <Trash2 size={32} className="muted" />
              <h2>Papelera</h2>
              <p>Las notas eliminadas se guardan aquí durante 30 días.</p>
              {trash.length > 0 && (
                <button className="btn danger" onClick={emptyTrash}>
                  <Trash2 size={15} /> Vaciar papelera
                </button>
              )}
            </div>
          </main>
        )
      ) : selected ? (
        <EditorPane
          note={selected}
          rev={rev}
          folders={folders}
          allTags={allTags}
          backlinks={backlinks}
          saveState={saveState}
          sidebarHidden={sidebarHidden}
          focusTitle={focusTitle}
          wiki={wiki}
          titlesKey={titlesKey}
          onShowSidebar={toggleSidebar}
          onUpdate={(patch, immediate) => updateNote(selected.id, patch, immediate)}
          onTogglePin={togglePin}
          onDelete={() => deleteNote()}
          onHistory={() => setModal({ type: 'history' })}
          onExport={exportNote}
          onNewFolder={newFolder}
          onOpenNote={(id) => setSelectedId(id)}
          onEditorReady={onEditorReady}
        />
      ) : (
        <EmptyPane sidebarHidden={sidebarHidden} onShowSidebar={toggleSidebar} onNew={() => createNote()} />
      )}

      {paletteOpen && (
        <CommandPalette
          notes={notes}
          commands={commands}
          onOpenNote={(id) => {
            if (view.type === 'trash') setViewState({ type: 'all' });
            setSelectedId(id);
          }}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {modal?.type === 'prompt' && <PromptModal {...modal} onClose={() => setModal(null)} />}
      {modal?.type === 'confirm' && <ConfirmModal {...modal} onClose={() => setModal(null)} />}
      {modal?.type === 'history' && selected && <HistoryModal note={selected} onRestore={restoreVersion} onClose={() => setModal(null)} />}
      {modal?.type === 'settings' && <SettingsModal info={info} onChooseDir={chooseDir} onClose={() => setModal(null)} />}
      {modal?.type === 'shortcuts' && <ShortcutsModal onClose={() => setModal(null)} />}

      <Toasts toasts={toasts} remove={removeToast} />
    </div>
  );
}
