import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, FileText, CornerDownLeft } from 'lucide-react';
import { searchNotes } from '../lib/search.js';
import { fold } from '../lib/text.js';

/**
 * Paleta de comandos (Ctrl+K): busca notas y ejecuta acciones.
 * Escribe ">" al principio para ver solo comandos.
 */
export default function CommandPalette({ notes, commands, onOpenNote, onClose }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);

  const results = useMemo(() => {
    const onlyCommands = query.startsWith('>');
    const q = fold(query.replace(/^>\s*/, '').trim());
    const cmds = commands
      .filter((c) => !c.hidden)
      .filter((c) => !q || fold(c.label).includes(q) || (c.keywords && fold(c.keywords).includes(q)))
      .map((c) => ({ kind: 'command', ...c }));
    if (onlyCommands) return cmds;
    const noteResults = (q ? searchNotes(notes, query) : [...notes].sort((a, b) => b.updated.localeCompare(a.updated)))
      .slice(0, 8)
      .map((r) => {
        const note = r.note || r;
        return { kind: 'note', id: note.id, label: note.title || 'Sin título', folder: note.folder };
      });
    return q ? [...noteResults, ...cmds.slice(0, 6)] : [...cmds.slice(0, 6), ...noteResults];
  }, [query, notes, commands]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (item) => {
    if (!item) return;
    onClose();
    if (item.kind === 'note') onOpenNote(item.id);
    else setTimeout(() => item.run(), 0);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  let lastKind = null;

  return createPortal(
    <div className="overlay palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Paleta de comandos">
        <div className="palette-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Busca una nota o escribe > para comandos…"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {results.length === 0 && <div className="palette-empty">Sin resultados</div>}
          {results.map((item, i) => {
            const header = item.kind !== lastKind ? (item.kind === 'note' ? 'Notas' : 'Comandos') : null;
            lastKind = item.kind;
            const Icon = item.kind === 'note' ? FileText : item.icon;
            return (
              <div key={item.kind + (item.id || item.label)}>
                {header && <div className="palette-group">{header}</div>}
                <button
                  className={`palette-item ${i === active ? 'active' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(item)}
                >
                  {Icon && <Icon size={15} />}
                  <span className="truncate">{item.label}</span>
                  {item.folder && <span className="palette-folder">{item.folder}</span>}
                  <span className="grow" />
                  {item.shortcut && <kbd>{item.shortcut}</kbd>}
                  {i === active && <CornerDownLeft size={13} className="palette-enter" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
