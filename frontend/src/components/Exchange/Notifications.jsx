import Button from '../Button/Button';

const labels = {
  draw: 'Жеребьёвка проведена',
  message: 'Новое сообщение',
  gift: 'Приближается вручение подарков',
  gift_sent: 'Тайный Санта отправил тебе подарок',
};

export default function Notifications({ entries, onOpen, busy = false }) {
  return (
    <div className="flow-stack">
      <h2>Уведомления</h2>
      {entries.length ? (
        <ul className="flow-list">
          {entries.map((entry) => <li key={entry.id} className="group-item-card">
            <strong>{labels[entry.type]}</strong>
            <span>{entry.title}{entry.read ? '' : ' · Новое'}</span>
            <Button variant={entry.read ? 'cream' : 'green'} disabled={busy} onClick={() => onOpen(entry)}>
              {entry.type === 'message' ? 'Открыть диалог' : 'Открыть комнату'}
            </Button>
          </li>)}
        </ul>
      ) : <p className="flow-info">Уведомлений пока нет.</p>}
    </div>
  );
}
