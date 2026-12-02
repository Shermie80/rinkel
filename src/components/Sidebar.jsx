import { memo, useMemo, useRef, useState } from 'react';
import {
  Search,
  SquarePen,
  FolderPlus,
  Folder,
  FolderOpen,
  Hash,
  Pin,
  Trash2,
  Files,
  ChevronRight,
  ChevronDown,
  ArrowUpDown,
  Settings,
  Command,
  Pencil,
  X,
  Plus,
  PanelLeftClose,
} from 'lucide-react';
import { Menu, MenuItem, MenuSep } from './ui.jsx';
import { highlightParts } from '../lib/search.js';
import { relativeDate } from '../lib/text.js';
import logo from '../assets/logo-64.png';

const SORTS = { updated: 'Última modificación', created: 'Fecha de creación', title: 'Título (A-Z)' };

function useStoredSet(key) {
  const [set, setSet] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    } catch {
      return new Set();
    }
  });
  const toggle = (v) =>
    setSet((prev) => {
      const next = new Set(prev);
      next.has(v) ? next.delete(v) : next.add(v);
      try {
        localStorage.setItem(key, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  return [set, toggle];
}

function Highlight({ text, query }) {
  if (!query) return text;
  return highlightParts(text, query).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>));
}

const NoteItem = memo(function NoteItem({ note, snippet, selected, query, onSelect, trash }) {
  return (
    <button className={`note-item ${selected ? 'selected' : ''}`} onClick={() => onSelect(note.id)} data-id={note.id}>
      <div className="note-item-top">
        <span className="note-item-title">
          <Highlight text={note.title || 'Sin título'} query={query} />
        </span>
        {note.pinned && !trash && <Pin size={12} className="note-pin" />}
      </div>
      {snippet ? (
        <div className="note-item-snippet">
          <Highlight text={snippet} query={query} />
        </div>
      ) : (
        <div className="note-item-snippet empty">Nota vacía</div>
      )}
      <div className="note-item-meta">
        <span>{trash ? `Eliminada ${relativeDate(note.deletedAt)}` : relativeDate(note.updated)}</span>
        {note.folder && (
          <span className="meta-folder">
            <Folder size={11} />
            {note.folder.split('/').pop()}
          </span>
        )}
        {note.tags.slice(0, 2).map((t) => (
          <span key={t} className="meta-tag">
            #{t}
          </span>
        ))}
      </div>
    </button>
  );
});

export default function Sidebar(props) {
  const {
    notes,
    folders,
    tags,
    view,
    setView,
    query,
    setQuery,
    items,
    trashCount,
    selectedId,
    onSelect,
    onNew,
    onNewFolder,
    onRenameFolder,
    onDeleteFolder,
    searchRef,
    sortMode,
    setSortMode,
    onOpenSettings,
    onOpenPalette,
    onCollapse,
  } = props;

  const [collapsedSections, toggleSection] = useStoredSet('rinkel.sections');
  const [collapsedFolders, toggleFolder] = useStoredSet('rinkel.folders');
  const [menu, setMenu] = useState(null); // { anchor, kind, value }
  const sortBtn = useRef(null);

  const counts = useMemo(() => {
    const byFolder = {};
    let pinned = 0;
    for (const n of notes) {
      if (n.pinned) pinned++;
      const parts = n.folder ? n.folder.split('/') : [];
      for (let i = 1; i <= parts.length; i++) {
        const f = parts.slice(0, i).join('/');
        byFolder[f] = (byFolder[f] || 0) + 1;
      }
    }
    return { byFolder, pinned };
  }, [notes]);

  const visibleFolders = folders.filter((f) => {
    const parts = f.split('/');
    for (let i = 1; i < parts.length; i++) if (collapsedFolders.has(parts.slice(0, i).join('/'))) return false;
    return true;
  });
  const hasChildren = (f) => folders.some((x) => x.startsWith(f + '/'));

  const is = (type, value) => view.type === type && (value === undefined || view.value === value);
  const isTrash = view.type === 'trash';

  const viewTitle =
    view.type === 'pinned'
      ? 'Fijadas'
      : view.type === 'folder'
        ? view.value.split('/').pop()
        : view.type === 'tag'
          ? `#${view.value}`
          : view.type === 'trash'
            ? 'Papelera'
            : 'Todas las notas';

  return (
    <aside className="sidebar">
      <div className="sidebar-head drag">
        <div className="brand">
          <img className="brand-logo" src={logo} alt="" draggable={false} />
          <span className="brand-name">Rinkel</span>
        </div>
        <div className="head-actions no-drag">
          <button className="icon-btn" onClick={onCollapse} title="Ocultar barra lateral (Ctrl + \)">
            <PanelLeftClose size={16} />
          </button>
          <button className="icon-btn" onClick={onOpenPalette} title="Paleta de comandos (Ctrl + K)">
            <Command size={16} />
          </button>
          <button className="icon-btn accent" onClick={onNew} title="Nueva nota (Ctrl + N)">
            <SquarePen size={16} />
          </button>
        </div>
      </div>

      <div className="search-box">
        <Search size={15} className="search-icon" />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar notas o #etiqueta"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('');
              e.currentTarget.blur();
            }
            if (e.key === 'ArrowDown' || e.key === 'Enter') {
              e.preventDefault();
              if (items[0]) onSelect(items[0].note.id, { focus: e.key === 'Enter' });
            }
          }}
        />
        {query ? (
          <button className="search-clear" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
            <X size={13} />
          </button>
        ) : (
          <kbd className="search-kbd">Ctrl F</kbd>
        )}
      </div>

      <nav className="nav">
        <button className={`nav-item ${is('all') ? 'active' : ''}`} onClick={() => setView({ type: 'all' })}>
          <Files size={15} />
          <span>Todas</span>
          <span className="count">{notes.length}</span>
        </button>
        <button className={`nav-item ${is('pinned') ? 'active' : ''}`} onClick={() => setView({ type: 'pinned' })}>
          <Pin size={15} />
          <span>Fijadas</span>
          <span className="count">{counts.pinned || ''}</span>
        </button>
        <button className={`nav-item ${is('trash') ? 'active' : ''}`} onClick={() => setView({ type: 'trash' })}>
          <Trash2 size={15} />
          <span>Papelera</span>
          <span className="count">{trashCount || ''}</span>
        </button>

        <div className="nav-section">
          <button className="section-head" onClick={() => toggleSection('folders')}>
            {collapsedSections.has('folders') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            <span>Carpetas</span>
          </button>
          <button className="icon-btn tiny" onClick={() => onNewFolder('')} title="Nueva carpeta">
            <Plus size={13} />
          </button>
        </div>
        {!collapsedSections.has('folders') && (
          <div className="nav-group">
            {folders.length === 0 && <div className="nav-empty">Sin carpetas</div>}
            {visibleFolders.map((f) => {
              const depth = f.split('/').length - 1;
              const open = !collapsedFolders.has(f);
              const children = hasChildren(f);
              return (
                <div
                  key={f}
                  className={`nav-item folder ${is('folder', f) ? 'active' : ''}`}
                  style={{ paddingLeft: 10 + depth * 14 }}
                  onClick={() => setView({ type: 'folder', value: f })}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu({ anchor: e.currentTarget, kind: 'folder', value: f });
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <span
                    className={`folder-toggle ${children ? '' : 'invisible'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFolder(f);
                    }}
                  >
                    {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </span>
                  {is('folder', f) ? <FolderOpen size={15} /> : <Folder size={15} />}
                  <span className="truncate">{f.split('/').pop()}</span>
                  <span className="count">{counts.byFolder[f] || ''}</span>
                  <button
                    className="icon-btn tiny row-action"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu({ anchor: e.currentTarget, kind: 'folder', value: f });
                    }}
                    aria-label="Opciones de carpeta"
                  >
                    <Pencil size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tags.length > 0 && (
          <>
            <div className="nav-section">
              <button className="section-head" onClick={() => toggleSection('tags')}>
                {collapsedSections.has('tags') ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <span>Etiquetas</span>
              </button>
            </div>
            {!collapsedSections.has('tags') && (
              <div className="tag-cloud">
                {tags.map(({ tag, count }) => (
                  <button
                    key={tag}
                    className={`tag-chip ${is('tag', tag) ? 'active' : ''}`}
                    onClick={() => setView(is('tag', tag) ? { type: 'all' } : { type: 'tag', value: tag })}
                  >
                    <Hash size={11} />
                    {tag}
                    <span className="tag-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </nav>

      <div className="list-head">
        <span className="list-title truncate">{query ? `Resultados` : viewTitle}</span>
        <span className="list-count">{items.length}</span>
        {!isTrash && !query && (
          <button ref={sortBtn} className="icon-btn tiny" title={`Ordenar: ${SORTS[sortMode]}`} onClick={() => setMenu({ anchor: sortBtn.current, kind: 'sort' })}>
            <ArrowUpDown size={13} />
          </button>
        )}
      </div>

      <div className="note-list">
        {items.length === 0 && (
          <div className="list-empty">
            {query ? (
              <>Nada coincide con «{query}»</>
            ) : isTrash ? (
              'La papelera está vacía'
            ) : (
              <>
                No hay notas aquí.
                <button className="link-btn" onClick={onNew}>
                  Crear una nota
                </button>
              </>
            )}
          </div>
        )}
        {items.map(({ note, snippet }) => (
          <NoteItem
            key={note.id}
            note={note}
            snippet={snippet}
            selected={note.id === selectedId}
            query={query}
            onSelect={onSelect}
            trash={isTrash}
          />
        ))}
      </div>

      <div className="sidebar-foot">
        <button className="foot-btn" onClick={onOpenSettings} title="Ajustes">
          <Settings size={14} />
          <span>Ajustes</span>
        </button>
        <span className="foot-hint">
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
        </span>
      </div>

      {menu?.kind === 'sort' && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)} align="right">
          {Object.entries(SORTS).map(([k, label]) => (
            <MenuItem
              key={k}
              active={sortMode === k}
              onClick={() => {
                setSortMode(k);
                setMenu(null);
              }}
            >
              {label}
            </MenuItem>
          ))}
        </Menu>
      )}
      {menu?.kind === 'folder' && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)}>
          <MenuItem
            icon={FolderPlus}
            onClick={() => {
              onNewFolder(menu.value);
              setMenu(null);
            }}
          >
            Nueva subcarpeta
          </MenuItem>
          <MenuItem
            icon={Pencil}
            onClick={() => {
              onRenameFolder(menu.value);
              setMenu(null);
            }}
          >
            Renombrar
          </MenuItem>
          <MenuSep />
          <MenuItem
            icon={Trash2}
            danger
            onClick={() => {
              onDeleteFolder(menu.value);
              setMenu(null);
            }}
          >
            Eliminar carpeta
          </MenuItem>
        </Menu>
      )}
    </aside>
  );
}
