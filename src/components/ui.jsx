import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CircleCheck, CircleAlert } from 'lucide-react';

// ---------- Modal ----------

export function Modal({ title, onClose, children, width = 460, className = '' }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} style={{ width }} role="dialog" aria-modal="true" aria-label={title}>
        {title && (
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
              <X size={16} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}

export function PromptModal({ title, label, initial = '', placeholder, confirmText = 'Aceptar', onSubmit, onClose }) {
  const [value, setValue] = useState(initial);
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const submit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    onSubmit(value.trim());
    onClose();
  };
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <form onSubmit={submit} className="modal-body">
        {label && <label className="field-label">{label}</label>}
        <input ref={ref} className="field" value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} />
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn primary" disabled={!value.trim()}>
            {confirmText}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmModal({ title, message, confirmText = 'Confirmar', danger, onConfirm, onClose }) {
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <div className="modal-body">
        <p className="modal-text">{message}</p>
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            ref={ref}
            className={`btn ${danger ? 'danger' : 'primary'}`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ---------- Menú desplegable ----------

export function Menu({ anchor, onClose, children, align = 'left' }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ top: -9999, left: -9999 });

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = anchor.getBoundingClientRect();
    const m = ref.current.getBoundingClientRect();
    let left = align === 'right' ? r.right - m.width : r.left;
    let top = r.bottom + 6;
    if (top + m.height > window.innerHeight - 8) top = Math.max(8, r.top - m.height - 6);
    left = Math.min(Math.max(8, left), window.innerWidth - m.width - 8);
    setPos({ top, left });
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || anchor?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div ref={ref} className="menu" style={pos} role="menu">
      {children}
    </div>,
    document.body
  );
}

export function MenuItem({ icon: Icon, children, onClick, danger, active, hint }) {
  return (
    <button className={`menu-item ${danger ? 'danger' : ''} ${active ? 'active' : ''}`} onClick={onClick} role="menuitem">
      {Icon && <Icon size={15} />}
      <span className="menu-label">{children}</span>
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
}

export const MenuSep = () => <div className="menu-sep" />;

// ---------- Toasts ----------

export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const remove = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (message, opts = {}) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((t) => [...t.slice(-3), { id, message, ...opts }]);
      setTimeout(() => remove(id), opts.duration || 4000);
    },
    [remove]
  );
  return { toasts, push, remove };
}

export function Toasts({ toasts, remove }) {
  return createPortal(
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type || ''}`}>
          {t.type === 'error' ? <CircleAlert size={16} /> : <CircleCheck size={16} />}
          <span>{t.message}</span>
          {t.action && (
            <button
              className="toast-action"
              onClick={() => {
                t.action.onClick();
                remove(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body
  );
}

export function Kbd({ keys }) {
  return (
    <span className="kbd-group">
      {keys.split('+').map((k) => (
        <kbd key={k}>{k}</kbd>
      ))}
    </span>
  );
}
