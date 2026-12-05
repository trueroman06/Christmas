import { useState } from 'react';
import Button from '../Button/Button';

export function WishlistDetails({ wishlist }) {
  return <div className="accordion-cells">
    <details className="acc-cell">
      <summary className="acc-cell__head">О себе и размеры</summary>
      <div className="acc-cell__body">
        <p>{wishlist.notes || 'Участник ещё не заполнил анкету.'}</p>
        {wishlist.sizes && <p>Размеры · {wishlist.sizes}</p>}
      </div>
    </details>
    <details className="acc-cell" open>
      <summary className="acc-cell__head">Вишлист</summary>
      <div className="acc-cell__body">
        {wishlist.items.length ? <ul className="flow-list">
          {wishlist.items.map(({ id, title, comment, url }) => (
            <li key={id}>
              {url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : <strong>{title}</strong>}
              {comment && <p>{comment}</p>}
            </li>
          ))}
        </ul> : 'Пожеланий пока нет.'}
      </div>
    </details>
    <details className="acc-cell">
      <summary className="acc-cell__head">Что не дарить</summary>
      <p className="acc-cell__body">{wishlist.unwantedGifts || 'Без ограничений.'}</p>
    </details>
  </div>;
}

export default function WishlistEditor({ wishlist, onSave, onCancel, busy = false }) {
  const [draft, setDraft] = useState(wishlist);
  const [error, setError] = useState('');
  const update = (field, value) => setDraft({ ...draft, [field]: value });
  function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (draft.items.some(({ title }) => !title.trim())) {
      setError('У каждой позиции должно быть название.');
      return;
    }
    setError('');
    onSave(draft);
  }

  return (
    <form className="darker-beige-box" onSubmit={submit}>
      <h3 className="box-heading">Мой вишлист</h3>
      <label className="pm-label">О себе
        <textarea className="pm-textarea" rows="2" maxLength={500} disabled={busy} value={draft.notes} onChange={(event) => update('notes', event.target.value)} />
      </label>
      <label className="pm-label">Размеры
        <input className="cg-input" maxLength={200} disabled={busy} value={draft.sizes} onChange={(event) => update('sizes', event.target.value)} />
      </label>
      <label className="pm-label">Что не дарить
        <textarea className="pm-textarea" rows="2" maxLength={500} disabled={busy} value={draft.unwantedGifts} onChange={(event) => update('unwantedGifts', event.target.value)} />
      </label>
      {draft.items.map((item, index) => {
        function updateItem(field, value) {
          update('items', draft.items.map((entry) => entry.id === item.id ? { ...entry, [field]: value } : entry));
        }
        return (
          <fieldset key={item.id} className="flow-item">
            <legend>Подарок {index + 1}</legend>
            <label className="pm-label">Название
              <input className="cg-input" required maxLength={100} disabled={busy} value={item.title} onChange={(event) => updateItem('title', event.target.value)} />
            </label>
            <label className="pm-label">Комментарий
              <input className="cg-input" maxLength={300} disabled={busy} value={item.comment} onChange={(event) => updateItem('comment', event.target.value)} />
            </label>
            <label className="pm-label">Ссылка
              <input type="url" className="cg-input" maxLength={1000} disabled={busy} value={item.url} onChange={(event) => updateItem('url', event.target.value)} />
            </label>
            <Button variant="ghost" disabled={busy} onClick={() => update('items', draft.items.filter(({ id }) => id !== item.id))}>Удалить позицию</Button>
          </fieldset>
        );
      })}
      <Button variant="cream" disabled={busy || draft.items.length >= 20} onClick={() => update('items', [...draft.items, {
        id: crypto.randomUUID(), title: '', comment: '', url: '',
      }])}>Добавить подарок</Button>
      {error && <p className="flow-error" role="alert">{error}</p>}
      <Button type="submit" variant="green" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить вишлист'}</Button>
      <Button variant="ghost" disabled={busy} onClick={onCancel}>Отмена</Button>
    </form>
  );
}
