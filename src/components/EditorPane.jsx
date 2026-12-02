import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pin,
  PinOff,
  History,
  Download,
  Ellipsis,
  Trash2,
  Folder,
  FolderPlus,
  ChevronDown,
  Check,
  Hash,
  X,
  FileText,
  Link2,
  PanelLeftOpen,
  RotateCcw,
  LoaderCircle,
  CircleCheck,
  CircleAlert,
  SquarePen,
} from 'lucide-react';
import NoteEditor from './NoteEditor.jsx';
import { Menu, MenuItem, MenuSep } from './ui.jsx';
import logo from '../assets/logo-64.png';
import { countWords, fullDate, relativeDate, stripMarkdown } from '../lib/text.js';

function TagEditor({ tags, allTags, onChange }) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);

  const add = (raw) => {
    const tag = raw.trim().replace(/^#+/, '').replace(/[\s,]+/g, '-').toLowerCase();
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setValue('');
  };
  const suggestions = value
    ? allTags.filter((t) => t.startsWith(value.toLowerCase().replace(/^#/, '')) && !tags.includes(t)).slice(0, 5)
    : [];

  return (
    <div className="tag-editor" onClick={() => inputRef.current?.focus()}>
      {tags.map((t) => (
        <span key={t} className="tag-pill">
          #{t}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onChange(tags.filter((x) => x !== t));
            }}
            aria-label={`Quitar etiqueta ${t}`}
          >
            <X size={11} />
          </button>
        </span>
      ))}
      <span className="tag-input-wrap">
        {!tags.length && !focused && <Hash size={13} className="tag-hint-icon" />}
        <input
          ref={inputRef}
          value={value}
          placeholder={tags.length ? '' : 'Añadir etiqueta'}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (value.trim()) add(value);
          }}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,\s]$/.test(v) && v.trim()) add(v);
            else setValue(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (suggestions[0] && value) add(suggestions[0]);
              else if (value.trim()) add(value);
            } else if (e.key === 'Backspace' && !value && tags.length) {
              onChange(tags.slice(0, -1));
            } else if (e.key === 'Escape') {
              setValue('');
              e.currentTarget.blur();
            }
          }}
          spellCheck={false}
        />
        {focused && suggestions.length > 0 && (
          <span className="tag-suggest">
            {suggestions.map((s) => (
              <button key={s} onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}>
                #{s}
              </button>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}

function SaveIndicator({ state }) {
  if (state === 'saving' || state === 'dirty')
    return (
      <span className="save-state">
        <LoaderCircle size={12} className="spin" /> Guardando…
      </span>
    );
  if (state === 'error')
    return (
      <span className="save-state error">
        <CircleAlert size={12} /> Error al guardar
      </span>
    );
  return (
    <span className="save-state ok">
      <CircleCheck size={12} /> Guardado
    </span>
  );
}

export function EmptyPane({ sidebarHidden, onShowSidebar, onNew }) {
  return (
    <main className="pane">
      <div className="pane-bar drag">
        {sidebarHidden && (
          <button className="icon-btn no-drag" onClick={onShowSidebar} title="Mostrar barra lateral (Ctrl + \)">
            <PanelLeftOpen size={16} />
          </button>
        )}
      </div>
      <div className="empty-state">
        <img className="empty-orb" src={logo} alt="" draggable={false} />
        <h2>Ninguna nota seleccionada</h2>
        <p>Elige una nota de la lista o crea una nueva.</p>
        <button className="btn primary" onClick={onNew}>
          <SquarePen size={15} /> Nueva nota
        </button>
        <div className="empty-hints">
          <span>
            <kbd>Ctrl</kbd> <kbd>N</kbd> nueva nota
          </span>
          <span>
            <kbd>Ctrl</kbd> <kbd>K</kbd> comandos
          </span>
          <span>
            <kbd>Ctrl</kbd> <kbd>/</kbd> atajos
          </span>
        </div>
      </div>
    </main>
  );
}

export function TrashPane({ note, sidebarHidden, onShowSidebar, onRestore, onDeleteForever }) {
  return (
    <main className="pane">
      <div className="pane-bar drag">
        {sidebarHidden && (
          <button className="icon-btn no-drag" onClick={onShowSidebar}>
            <PanelLeftOpen size={16} />
          </button>
        )}
        <span className="crumb">
          <Trash2 size={13} /> Papelera
        </span>
        <div className="bar-actions no-drag">
          <button className="btn small" onClick={() => onRestore(note.id)}>
            <RotateCcw size={14} /> Restaurar
          </button>
          <button className="btn small danger" onClick={() => onDeleteForever(note.id)}>
            <Trash2 size={14} /> Eliminar para siempre
          </button>
        </div>
      </div>
      <div className="pane-scroll">
        <div className="doc">
          <div className="trash-banner">
            Esta nota está en la papelera desde {fullDate(note.deletedAt)}. Se eliminará automáticamente a los 30 días.
          </div>
          <h1 className="title-input readonly">{note.title}</h1>
          <pre className="trash-content">{note.content || 'Nota vacía'}</pre>
        </div>
      </div>
    </main>
  );
}

export default function EditorPane({
  note,
  rev,
  folders,
  allTags,
  backlinks,
  saveState,
  sidebarHidden,
  focusTitle,
  wiki,
  titlesKey,
  onShowSidebar,
  onUpdate,
  onTogglePin,
  onDelete,
  onHistory,
  onExport,
  onNewFolder,
  onOpenNote,
  onEditorReady,
}) {
  const [menu, setMenu] = useState(null);
  const titleRef = useRef(null);
  const editorRef = useRef(null);
  const folderBtn = useRef(null);
  const moreBtn = useRef(null);
  const exportBtn = useRef(null);

  useEffect(() => {
    if (focusTitle && titleRef.current) {
      titleRef.current.focus();
      titleRef.current.select();
    }
  }, [focusTitle, note.id]);

  // Ajusta la altura del título (textarea) al contenido.
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = el.scrollHeight + 'px';
  }, [note.title, note.id]);

  const stats = useMemo(() => {
    const plain = stripMarkdown(note.content);
    const words = countWords(plain);
    return { words, chars: plain.length, minutes: Math.max(1, Math.round(words / 220)) };
  }, [note.content]);

  const handleReady = (ed) => {
    editorRef.current = ed;
    onEditorReady(ed);
  };

  const close = () => setMenu(null);

  return (
    <main className="pane">
      <div className="pane-bar drag">
        {sidebarHidden && (
          <button className="icon-btn no-drag" onClick={onShowSidebar} title="Mostrar barra lateral (Ctrl + \)">
            <PanelLeftOpen size={16} />
          </button>
        )}
        <button ref={folderBtn} className="crumb crumb-btn no-drag" onClick={() => setMenu('folder')} title="Mover a carpeta">
          <Folder size={13} />
          <span className="truncate">{note.folder ? note.folder.replace(/\//g, ' / ') : 'Sin carpeta'}</span>
          <ChevronDown size={12} />
        </button>
        <span className="bar-meta" title={`Creada: ${fullDate(note.created)}\nModificada: ${fullDate(note.updated)}`}>
          Editada {relativeDate(note.updated)}
        </span>
        <div className="bar-actions no-drag">
          <button className={`icon-btn ${note.pinned ? 'on' : ''}`} onClick={onTogglePin} title={note.pinned ? 'Desfijar (Ctrl+Shift+D)' : 'Fijar (Ctrl+Shift+D)'}>
            {note.pinned ? <PinOff size={16} /> : <Pin size={16} />}
          </button>
          <button className="icon-btn" onClick={onHistory} title="Historial de versiones (Ctrl+H)">
            <History size={16} />
          </button>
          <button ref={exportBtn} className="icon-btn" onClick={() => setMenu('export')} title="Exportar">
            <Download size={16} />
          </button>
          <button ref={moreBtn} className="icon-btn" onClick={() => setMenu('more')} title="Más opciones">
            <Ellipsis size={16} />
          </button>
        </div>
      </div>

      <div className="pane-scroll">
        <div className="doc">
          <textarea
            ref={titleRef}
            className="title-input"
            rows={1}
            value={note.title}
            placeholder="Sin título"
            spellCheck
            onChange={(e) => onUpdate({ title: e.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
                e.preventDefault();
                editorRef.current?.commands.focus('start');
              }
            }}
          />
          <TagEditor tags={note.tags} allTags={allTags} onChange={(tags) => onUpdate({ tags }, true)} />

          <NoteEditor
            key={`${note.id}:${rev}`}
            initialContent={note.content}
            onChange={(content) => onUpdate({ content })}
            onReady={handleReady}
            wiki={wiki}
            titlesKey={titlesKey}
          />

          {backlinks.length > 0 && (
            <div className="backlinks">
              <div className="backlinks-head">
                <Link2 size={13} /> Enlazada desde {backlinks.length} {backlinks.length === 1 ? 'nota' : 'notas'}
              </div>
              <div className="backlinks-list">
                {backlinks.map((b) => (
                  <button key={b.id} className="backlink" onClick={() => onOpenNote(b.id)}>
                    <FileText size={13} />
                    {b.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="status-bar">
        <span>{stats.words.toLocaleString('es')} palabras</span>
        <span>{stats.chars.toLocaleString('es')} caracteres</span>
        <span>{stats.minutes} min de lectura</span>
        <span className="grow" />
        <SaveIndicator state={saveState} />
      </footer>

      {menu === 'folder' && (
        <Menu anchor={folderBtn.current} onClose={close}>
          <MenuItem
            icon={note.folder === '' ? Check : FileText}
            active={note.folder === ''}
            onClick={() => {
              onUpdate({ folder: '' }, true);
              close();
            }}
          >
            Sin carpeta
          </MenuItem>
          {folders.map((f) => (
            <MenuItem
              key={f}
              icon={note.folder === f ? Check : Folder}
              active={note.folder === f}
              onClick={() => {
                onUpdate({ folder: f }, true);
                close();
              }}
            >
              <span style={{ paddingLeft: (f.split('/').length - 1) * 12 }}>{f.split('/').pop()}</span>
            </MenuItem>
          ))}
          <MenuSep />
          <MenuItem
            icon={FolderPlus}
            onClick={() => {
              close();
              onNewFolder('', (created) => onUpdate({ folder: created }, true));
            }}
          >
            Nueva carpeta…
          </MenuItem>
        </Menu>
      )}
      {menu === 'export' && (
        <Menu anchor={exportBtn.current} onClose={close} align="right">
          {[
            ['md', 'Markdown (.md)'],
            ['txt', 'Texto plano (.txt)'],
            ['pdf', 'PDF (.pdf)'],
            ['html', 'Página web (.html)'],
          ].map(([fmt, label]) => (
            <MenuItem
              key={fmt}
              icon={FileText}
              onClick={() => {
                close();
                onExport(fmt);
              }}
            >
              {label}
            </MenuItem>
          ))}
        </Menu>
      )}
      {menu === 'more' && (
        <Menu anchor={moreBtn.current} onClose={close} align="right">
          <MenuItem icon={note.pinned ? PinOff : Pin} hint="Ctrl+Shift+D" onClick={() => (close(), onTogglePin())}>
            {note.pinned ? 'Desfijar' : 'Fijar'}
          </MenuItem>
          <MenuItem icon={History} hint="Ctrl+H" onClick={() => (close(), onHistory())}>
            Historial de versiones
          </MenuItem>
          <MenuSep />
          <MenuItem icon={Trash2} danger hint="Ctrl+Supr" onClick={() => (close(), onDelete())}>
            Mover a la papelera
          </MenuItem>
        </Menu>
      )}
    </main>
  );
}
