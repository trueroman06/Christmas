import { useState } from 'react';
import Button from '../Button/Button';
import Invite from '../Exchange/Invite';
import './CreateGroupModal.css';

export default function CreateGroupModal({ onCreated, onOpenGroup, onClose, busy = false }) {
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = fields.get('title').trim();
    const drawDate = fields.get('drawDate');
    const giftDate = fields.get('giftDate');
    if (!title || drawDate > giftDate) {
      setError(!title ? 'Введи название группы.' : 'Дата вручения должна быть в день жеребьёвки или позже.');
      return;
    }
    setError('');
    const group = await onCreated({
      title, drawDate, giftDate, budget: Number(fields.get('budget')),
      currency: fields.get('currency'), maxMembers: Number(fields.get('maxMembers')),
    });
    if (group) setCreated(group);
  }

  return created ? (
    <div className="create-group">
      <h2 className="create-group__title">Группа «{created.title}» создана</h2>
      <Invite code={created.inviteCode} />
      <Button variant="green" onClick={() => onOpenGroup(created.id)}>Открыть комнату</Button>
      <Button variant="ghost" onClick={onClose}>На главный экран</Button>
    </div>
  ) : (
    <form className="create-group" onSubmit={submit}>
      <h2 className="create-group__title">Создать группу</h2>
      <label className="cg-label">Название группы
        <input className="cg-input" name="title" maxLength={80} required placeholder="Тайный Санта в офисе" />
      </label>
      <div className="cg-row-2">
        <label className="cg-label">Дата жеребьёвки<input type="date" className="cg-input" name="drawDate" required /></label>
        <label className="cg-label">Дата вручения<input type="date" className="cg-input" name="giftDate" required /></label>
      </div>
      <div className="cg-row-2">
        <label className="cg-label">Бюджет подарка<input type="number" className="cg-input" name="budget" min="0" max="100000000" step=".01" required /></label>
        <label className="cg-label">Валюта
          <select className="cg-input" name="currency"><option value="KZT">₸ Тенге</option><option value="RUB">₽ Рубли</option></select>
        </label>
      </div>
      <label className="cg-label">Максимум участников<input type="number" className="cg-input" name="maxMembers" min="3" max="100" defaultValue="10" required /></label>
      {error && <p className="flow-error" role="alert">{error}</p>}
      <Button type="submit" variant="red" disabled={busy}>Создать и получить ссылку</Button>
    </form>
  );
}
