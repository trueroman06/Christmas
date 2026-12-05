import { useEffect, useRef } from 'react';
import Garland from '../Garland/Garland';
import Snowfall from '../Snowfall/Snowfall';
import './Modal.css';

export default function Modal({ isOpen, onClose, children }) {
  const closeButton = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    const trigger = document.activeElement;
    closeButton.current.focus();
    return () => trigger?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  function handleKeyDown(event) {
    if (event.key === 'Escape') onClose();
    if (event.key !== 'Tab') return;

    const controls = Array.from(event.currentTarget.querySelectorAll(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], summary, [tabindex="0"]',
    )).filter((element) => element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div className="santa-modal-backdrop" onClick={onClose} onKeyDown={handleKeyDown}
      role="dialog" aria-modal="true" aria-label="Тайный Санта">
      <Snowfall layerClass="snowfall-over-blur" fromTop />

      <div className="santa-modal-card" onClick={(e) => e.stopPropagation()}>
        <Garland count={14} />

        <button
          ref={closeButton}
          type="button"
          className="modal-close-circle"
          onClick={onClose}
          aria-label="Закрыть окно"
        >
          ✕
        </button>

        <div className="santa-modal-scroll">
          <div className="santa-modal-content">{children}</div>
        </div>
      </div>
    </div>
  );
}
