import { useEffect, useState } from 'react';
import { FolderOpen, FolderInput, RotateCcw, History, Sparkles } from 'lucide-react';
import { Modal, Kbd } from './ui.jsx';
import { fullDate, relativeDate, countWords, stripMarkdown } from '../lib/text.js';

export function HistoryModal({ note, onRestore, onClose }) {
  const [versions, setVersions] = useState(null);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    window.api.listHistory(note.id).then(setVersions);
  }, [note.id]);

  const current = versions?.[selected];

  return (
    <Modal title={`Historial · ${note.title || 'Sin título'}`} onClose={onClose} width={860} className="history-modal">
      {!versions ? (
        <div className="modal-body muted">Cargando…</div>
      ) : versions.length === 0 ? (
        <div className="modal-body history-empty">
          <History size={28} />
          <p>Todavía no hay versiones guardadas.</p>
          <p className="muted">Rinkel guarda una versión cada 5 minutos de edición y cada vez que pulsas Ctrl + S.</p>
        </div>
      ) : (
        <div className="history">
          <div className="history-list">
            {versions.map((v, i) => (
              <button key={v.file} className={`history-item ${i === selected ? 'active' : ''}`} onClick={() => setSelected(i)}>
                <span className="history-date">{fullDate(v.date)}</span>
                <span className="history-sub">
                  {relativeDate(v.date)} · {countWords(stripMarkdown(v.content))} palabras
                </span>
              </button>
            ))}
          </div>
          <div className="history-preview">
            <div className="history-preview-head">
              <strong className="truncate">{current.title}</strong>
              <button
                className="btn primary small"
                onClick={() => {
                  onRestore(current);
                  onClose();
                }}
              >
                <RotateCcw size={14} /> Restaurar esta versión
              </button>
            </div>
            <pre className="history-content">{current.content || 'Nota vacía'}</pre>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function SettingsModal({ info, onChooseDir, onClose }) {
  return (
    <Modal title="Ajustes" onClose={onClose} width={520}>
      <div className="modal-body settings">
        <section>
          <h3>Carpeta de notas</h3>
          <p className="muted">Cada nota es un archivo .md dentro de esta carpeta. Puedes usar una carpeta sincronizada (Drive, Dropbox, OneDrive).</p>
          <div className="path-box" title={info.notesDir}>
            {info.notesDir}
          </div>
          <div className="row-actions">
            <button className="btn" onClick={() => window.api.openNotesDir()}>
              <FolderOpen size={15} /> Abrir en el Explorador
            </button>
            <button className="btn" onClick={onChooseDir}>
              <FolderInput size={15} /> Cambiar carpeta…
            </button>
          </div>
        </section>
        <section>
          <h3>Apariencia</h3>
          <p className="muted">
            <Sparkles size={13} style={{ verticalAlign: '-2px' }} />{' '}
            {info.acrylic
              ? 'Efecto acrylic nativo de Windows activado.'
              : 'Tu sistema no soporta el acrylic nativo (requiere Windows 11 22H2). Se usa un efecto glass simulado.'}
          </p>
        </section>
        <section>
          <h3>Acerca de</h3>
          <p className="muted">Rinkel {info.version} · Notas locales en Markdown, sin base de datos.</p>
        </section>
      </div>
    </Modal>
  );
}

export const SHORTCUTS = [
  ['Ctrl+K', 'Paleta de comandos'],
  ['Ctrl+N', 'Nueva nota'],
  ['Ctrl+F', 'Buscar notas'],
  ['Ctrl+S', 'Guardar y crear versión'],
  ['Ctrl+Shift+D', 'Fijar / desfijar nota'],
  ['Ctrl+H', 'Historial de versiones'],
  ['Ctrl+Supr', 'Mover nota a la papelera'],
  ['Alt+↑ / Alt+↓', 'Nota anterior / siguiente'],
  ['Ctrl+\\', 'Mostrar / ocultar barra lateral'],
  ['Ctrl+Shift+N', 'Nueva carpeta'],
  ['Ctrl+/', 'Ver atajos'],
  ['[[', 'Enlazar otra nota'],
  ['Ctrl+clic', 'Abrir enlace o nota enlazada'],
  ['Ctrl+B / Ctrl+I', 'Negrita / cursiva'],
  ['Ctrl+Shift+8', 'Lista con viñetas'],
  ['Ctrl+Shift+9', 'Lista de tareas'],
];

export function ShortcutsModal({ onClose }) {
  return (
    <Modal title="Atajos de teclado" onClose={onClose} width={480}>
      <div className="modal-body shortcuts">
        {SHORTCUTS.map(([keys, label]) => (
          <div key={keys} className="shortcut-row">
            <span>{label}</span>
            {keys.includes(' / ') ? (
              <span className="kbd-alt">
                {keys.split(' / ').map((k, i) => (
                  <span key={k}>
                    {i > 0 && <span className="muted"> / </span>}
                    <Kbd keys={k} />
                  </span>
                ))}
              </span>
            ) : (
              <Kbd keys={keys} />
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
