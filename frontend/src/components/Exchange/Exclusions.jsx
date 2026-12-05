import { useState } from 'react';
import Button from '../Button/Button';

export default function Exclusions({ members, exclusions, onChange, busy = false }) {
  const [giverId, setGiverId] = useState('');
  const [receiverId, setReceiverId] = useState('');
  const [mutual, setMutual] = useState(true);
  const name = (id) => members.find((member) => member.id === id)?.name;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const pairs = [{ giverId, receiverId }];
    if (mutual) pairs.push({ giverId: receiverId, receiverId: giverId });
    if (await onChange(pairs)) {
      setGiverId('');
      setReceiverId('');
    }
  }

  return (
    <details className="members-strip-card flow-details">
      <summary>Исключения ({exclusions.length})</summary>
      <form className="flow-stack" onSubmit={submit}>
        <div className="cg-row-2">
          <label className="cg-label">Даритель
            <select className="cg-input" required disabled={busy} value={giverId} onChange={(event) => setGiverId(event.target.value)}>
              <option value="">Выбери участника</option>
              {members.map(({ id, name }) => <option key={id} value={id} disabled={id === receiverId}>{name}</option>)}
            </select>
          </label>
          <label className="cg-label">Не дарит участнику
            <select className="cg-input" required disabled={busy} value={receiverId} onChange={(event) => setReceiverId(event.target.value)}>
              <option value="">Выбери участника</option>
              {members.map(({ id, name }) => <option key={id} value={id} disabled={id === giverId}>{name}</option>)}
            </select>
          </label>
        </div>
        <label className="flow-check"><input type="checkbox" disabled={busy} checked={mutual} onChange={(event) => setMutual(event.target.checked)} /> В обе стороны</label>
        <Button type="submit" variant="cream" disabled={busy || members.length < 2}>Добавить исключение</Button>
      </form>
      {exclusions.length > 0 && <ul className="flow-list">
        {exclusions.map((pair) => (
          <li key={pair.giverId + pair.receiverId} className="popup-member-row">
            <span>{name(pair.giverId)} → {name(pair.receiverId)}</span>
            <Button variant="ghost" disabled={busy} onClick={() => onChange([pair], true)}>Удалить</Button>
          </li>
        ))}
      </ul>}
    </details>
  );
}
