import { useState } from 'react';

export default function Invite({ code }) {
  const [feedback, setFeedback] = useState('');
  const link = new URL(window.location.pathname, window.location.origin);
  link.searchParams.set('join', code);

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Скопировано в буфер обмена.');
    } catch {
      setFeedback('Выдели и скопируй текст вручную.');
    }
  }

  return (
    <div className="share-box">
      <div className="share-row">
        <label className="cg-label">Код приглашения<input className="share-input" readOnly value={code} /></label>
        <button type="button" className="mini-copy-btn" onClick={() => copy(code)}>Копировать код</button>
      </div>
      <div className="share-row">
        <label className="cg-label">Ссылка<input className="share-input" readOnly value={link.href} /></label>
        <button type="button" className="mini-copy-btn" onClick={() => copy(link.href)}>Копировать ссылку</button>
      </div>
      {feedback && <p className="copy-toast" role="status">{feedback}</p>}
    </div>
  );
}
