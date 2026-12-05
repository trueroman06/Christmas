import { useEffect, useRef, useState } from 'react';
import Button from '../Button/Button';

export default function Chats({ groups, selection, chats, onSelect, onBack, loading, renderConversation }) {
  const drawn = groups.filter(({ status }) => status === 'drawn');
  const groupId = drawn.some(({ id }) => id === selection.groupId) ? selection.groupId : '';
  const dialogs = groupId ? chats : [];
  const chat = dialogs.find(({ id }) => id === selection.chatId);
  return (
    <div className="flow-stack">
      <h2>Анонимные чаты</h2>
      {onBack && <button type="button" className="text-link-btn" onClick={onBack}>В комнату группы</button>}
      {drawn.length ? (
        <label className="cg-label">Группа
          <select className="cg-input" value={groupId} onChange={(event) => onSelect(event.target.value, '')}>
            <option value="">Выбери группу</option>
            {drawn.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
      ) : <p className="flow-info">Чаты откроются после жеребьёвки.</p>}
      {groupId && loading && <p role="status">Загружаем диалоги…</p>}
      {dialogs.length > 0 && <div className="status-buttons-row">
        {dialogs.map(({ id, role, peerName }) => (
          <Button key={id} variant={id === chat?.id ? 'green' : 'cream'} onClick={() => onSelect(groupId, id)}>
            {role === 'giver' ? 'Получатель · ' + peerName : peerName}
          </Button>
        ))}
      </div>}
      {chat && renderConversation(chat)}
    </div>
  );
}

export function Conversation({ chat, messages, onSend, onLoadOlder, loading = false,
  loadingOlder = false, sending = false, unavailable = false, readOnly = false }) {
  const [text, setText] = useState('');
  const end = useRef(null);
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    const list = end.current;
    list.scrollTop = list.scrollHeight;
  }, [lastId]);

  return (
    <section className="flow-stack" aria-label={chat.peerName}>
      {onLoadOlder && <Button variant="cream" disabled={loadingOlder} onClick={onLoadOlder}>
        {loadingOlder ? 'Загружаем…' : 'Показать ранние сообщения'}
      </Button>}
      <div className="chat-transcript" role="log" aria-label="Сообщения" ref={end} tabIndex={0}>
        {loading && <p>Загружаем сообщения…</p>}
        {!loading && !unavailable && messages.length === 0 && <p>Здесь пока нет сообщений.</p>}
        {messages.map(({ id, senderRole, text, createdAt }) => {
          const mine = senderRole === chat.role;
          return <article key={id} className={'chat-message' + (mine ? ' chat-message--mine' : '')}>
            <div><strong>{mine ? 'Ты' : chat.peerName}</strong>{' · '}
              <time dateTime={createdAt}>{new Date(createdAt).toLocaleString('ru', {
                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
              })}</time>
            </div>
            <p>{text}</p>
          </article>;
        })}
      </div>
      {readOnly ? <p className="flow-info">Группа закрыта. История чата доступна для чтения.</p> : <form className="flow-stack" onSubmit={async (event) => {
        event.preventDefault();
        if (!sending && !loading && !unavailable && await onSend(text)) setText('');
      }}>
        <label className="pm-label">Сообщение
          <textarea className="pm-textarea" rows="2" maxLength={1000} required disabled={sending || unavailable} value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <Button type="submit" variant="green" disabled={sending || loading || unavailable || !text.trim()}>
          {sending ? 'Отправляем…' : 'Отправить'}
        </Button>
      </form>}
    </section>
  );
}
