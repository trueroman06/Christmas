import { useState } from 'react';
import Button from '../Button/Button';
import { formatBudget, formatDate } from '../../demo/exchange';
import './GroupsModal.css';

function invitationCode(value) {
  const input = value.trim();
  try {
    return (new URL(input).searchParams.get('join') || '').trim().toUpperCase();
  } catch {
    return input.toUpperCase();
  }
}

export default function GroupsModal({ groups, initialCode, onSelectGroup, onPreview, onJoin, busy = false }) {
  const [input, setInput] = useState(initialCode || '');
  const [pending, setPending] = useState(null);

  async function preview(event) {
    event.preventDefault();
    const code = invitationCode(input);
    const group = await onPreview(code);
    if (group?.alreadyMember) onSelectGroup(group.id);
    else if (group) setPending({ ...group, code });
  }

  return (
    <div className="groups-modal">
      <h2 className="groups-modal__title">Мои группы</h2>
      {pending ? (
        <div className="darker-beige-box">
          <p>Вступить в группу «{pending.title}»?</p>
          <Button variant="green" disabled={busy} onClick={() => onJoin(pending.code)}>Подтвердить вступление</Button>
          <Button variant="cream" onClick={() => setPending(null)}>Отмена</Button>
        </div>
      ) : (
        <form className="join-code-bar" onSubmit={preview}>
          <input className="join-code-input" aria-label="Код или ссылка приглашения" placeholder="Код или ссылка приглашения" value={input} onChange={(event) => setInput(event.target.value)} maxLength={500} required />
          <button type="submit" className="join-code-btn" disabled={busy}>Вступить</button>
        </form>
      )}
      {groups.length === 0 ? <p className="groups-empty">Ты пока не состоишь ни в одной группе.</p> : (
        <div className="groups-list">
          {groups.map((group) => (
            <div key={group.id} className="group-item-card">
              <div className="group-item-top">
                <strong className="group-item-name">{group.title}</strong>
                <span className={'role-tag ' + (group.role === 'organizer' ? 'role-tag--org' : 'role-tag--part')}>
                  {group.role === 'organizer' ? 'Организатор и участник' : 'Участник'}
                </span>
              </div>
              <div className="group-item-meta">
                <span>Бюджет {formatBudget(group)}</span>
                <span>Вручение {formatDate(group.giftDate)}</span>
                {group.closed ? <span>Группа закрыта</span>
                  : group.status === 'cancelled' && <span>Обмен отменён</span>}
              </div>
              <Button variant="green" onClick={() => onSelectGroup(group.id)}>Открыть комнату</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
