import { useEffect, useRef, useState } from 'react';
import { avatarSource } from '../../api/client';
import Button from '../Button/Button';
import Invite from '../Exchange/Invite';
import Exclusions from '../Exchange/Exclusions';
import WishlistEditor, { WishlistDetails } from '../Exchange/Wishlist';
import { formatBudget, formatDate } from '../../demo/exchange';
import './ParticipantModal.css';

const confirmations = {
  draw: 'Запустить жеребьёвку? После запуска состав и исключения нельзя изменить.',
  purchased: 'Подтвердить, что подарок куплен?',
  sent: 'Подтвердить отправку подарка? Тайный Санта останется анонимным.',
  received: 'Подтвердить, что подарок получен?',
  reveal: 'Раскрыть имя твоего Тайного Санты и завершить участие?',
  anonymous: 'Сохранить анонимность Тайного Санты и завершить участие?',
  revealSelf: 'Показать своё имя только получателю твоего подарка?',
  close: 'Закрыть группу? Участники смогут посмотреть результаты и переписку. Состав и данные обмена больше нельзя будет менять.',
  delete: 'Удалить группу вместе с её вишлистами, результатами и перепиской у всех участников?',
};

const giftFeedback = {
  purchased: 'Покупка подтверждена.',
  sent: 'Отправка подтверждена.',
  received: 'Получение подтверждено.',
};

export default function ParticipantModal({ group, onAction, onSaveWishlist, onGiftStatus, onReveal, onCloseGroup, onDeleteGroup, onOpenChats, onBack, onClearError,
  demo = false, busy = false }) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [feedback, setFeedback] = useState('');
  const confirmation = useRef(null);
  useEffect(() => {
    if (confirm) confirmation.current?.focus();
  }, [confirm]);
  if (!group) return <p>Комната недоступна.</p>;

  const organizer = group.role === 'organizer';
  const waiting = group.status === 'lobby' && !group.closed;

  function begin(action) {
    onClearError();
    setFeedback('');
    setConfirm(action);
  }

  async function confirmAction() {
    if (confirm === 'draw') {
      if (!await onAction('draw')) return;
      setFeedback('Жеребьёвка проведена.');
    } else if (confirm === 'reveal' || confirm === 'anonymous') {
      if (!onAction('finish', confirm)) return;
    } else if (confirm === 'revealSelf') {
      if (!await onReveal('self')) return;
    } else if (confirm === 'close') {
      if (!await onCloseGroup()) return;
    } else if (confirm === 'delete') {
      if (!await onDeleteGroup()) return;
    } else {
      if (!await onGiftStatus(confirm)) return;
      setFeedback(giftFeedback[confirm]);
    }
    setConfirm('');
  }

  return (
    <div className="participant-view">
      <button className="text-link-btn" type="button" disabled={busy} onClick={onBack}>Мои группы</button>
      <div className="group-header-plaque">
        <h2 id="room-title" className="group-header-plaque__title">{group.title}</h2>
        <p>{organizer ? 'Организатор и участник' : 'Участник'}</p>
        <div className="group-header-plaque__meta">
          <span>Жеребьёвка {formatDate(group.drawDate)}</span>
          <span>Вручение {formatDate(group.giftDate)}</span>
          <span>Бюджет {formatBudget(group)}</span>
        </div>
      </div>
      <details className="members-strip-card flow-details">
        <summary>Участники ({group.members.length})</summary>
        <ul className="scrollable-popup-list flow-list">
          {group.members.map(({ id, name, avatar }) => <li key={id} className="flow-member">
            <span className="mini-avatar-circle" aria-hidden="true">
              {avatar ? <img src={avatarSource(avatar)} alt="" /> : name.slice(0, 1)}
            </span>
            {name}
          </li>)}
        </ul>
      </details>

      {group.closed && <p className="flow-info">{group.historyRevision
        ? 'Группа закрыта после удаления аккаунта участника. Комната доступна для просмотра.'
        : 'Организатор закрыл группу. Комната доступна для просмотра.'}</p>}

      {group.status === 'cancelled' ? <p className="flow-info">Обмен отменён. Данные жеребьёвки для этой группы удалены.</p> : <>
        {waiting && <p className="flow-info">Ожидание жеребьёвки · {formatDate(group.drawDate)}</p>}
        {waiting && group.inviteCode && <details className="members-strip-card flow-details">
          <summary>Приглашение</summary><Invite code={group.inviteCode} />
        </details>}
        {group.closed ? (
          <details className="members-strip-card flow-details">
            <summary>Мой вишлист</summary>
            <WishlistDetails wishlist={group.wishlist} />
          </details>
        ) : editing ? (
          <WishlistEditor wishlist={group.wishlist} busy={busy} onCancel={() => {
            onClearError();
            setEditing(false);
          }} onSave={async (draft) => {
            if (await onSaveWishlist(draft)) {
              setEditing(false);
              setFeedback('Вишлист сохранён.');
            }
          }} />
        ) : <Button variant="cream" disabled={busy} onClick={() => { setFeedback(''); setEditing(true); }}>Мой вишлист</Button>}
      </>}

      {group.status !== 'cancelled' && <>
        {waiting && organizer && <>
          <Exclusions members={group.members} exclusions={group.exclusions} busy={busy} onChange={(...args) => onAction('exclusion', ...args)} />
          <Button variant="red" disabled={busy} onClick={() => begin('draw')}>Запустить жеребьёвку</Button>
        </>}

        {group.recipient && <section className="recipient-card" aria-label="Твой получатель">
          <div className="recipient-top">
            <div><p className="recipient-tag">Твой получатель</p><h3 className="recipient-name">{group.recipient.name}</h3></div>
            <div className="recipient-avatar">
              {group.recipient.avatar ? <img src={avatarSource(group.recipient.avatar)} alt="" /> : <span aria-hidden="true">🎁</span>}
            </div>
          </div>
          <WishlistDetails wishlist={group.recipient.wishlist} />
          {onOpenChats && <div className="status-buttons-row">
            <Button variant="green" onClick={() => onOpenChats(group.recipientChatId)}>Написать получателю</Button>
            <Button variant="cream" onClick={() => onOpenChats(group.santaChatId)}>Написать Санте</Button>
          </div>}
        </section>}

        {group.recipient && <div>
          <div className="status-buttons-row">
            <Button variant={group.purchased ? 'green' : 'cream'} disabled={group.closed || busy || group.purchased} onClick={() => begin('purchased')}>
              {group.purchased ? '✓ Подарок куплен' : 'Подарок куплен'}
            </Button>
            <Button variant={group.sent ? 'green' : 'cream'} disabled={group.closed || busy || group.sent} onClick={() => begin('sent')}>
              {group.sent ? '✓ Подарок отправлен' : 'Подарок отправлен'}
            </Button>
            <Button variant={group.received ? 'green' : 'cream'} disabled={group.closed || busy || group.received} onClick={() => begin('received')}>
              {group.received ? '✓ Подарок получен' : 'Подарок получен'}
            </Button>
          </div>
          <div aria-live="polite">
            {group.incomingSent && <p className="saved-ok gift-status-notice">Тайный Санта отправил тебе подарок.</p>}
            {group.recipientReceived && <p className="saved-ok gift-status-notice">Твой получатель подтвердил вручение.</p>}
          </div>
        </div>}

        {group.progress && <section className="flow-info" aria-label="Общий прогресс">
          <h3>Общий прогресс</h3>
          <p>Купили {group.progress.purchasedCount} из {group.progress.total} · Получили {group.progress.receivedCount} из {group.progress.total}</p>
        </section>}

        {group.recipient && group.reveal && <section className="darker-beige-box" aria-label="Раскрытие Санты">
          <h3>Раскрытие Санты</h3>
          {group.reveal.available ? <>
            {group.reveal.incoming.santaName
              ? <p>Твой Тайный Санта — <strong>{group.reveal.incoming.santaName}</strong>.</p>
              : group.closed ? <p>Имя Санты осталось скрыто.</p>
              : group.reveal.incoming.requested
                ? <p>Запрос отправлен твоему Санте.</p>
                : <Button variant="cream" disabled={busy} onClick={() => onReveal('request')}>Попросить Санту раскрыться</Button>}
            {group.reveal.outgoing.revealed
              ? <p>Твой получатель видит твоё имя.</p>
              : !group.closed && <>
                {group.reveal.outgoing.requested && <p>{group.recipient.name} просит тебя раскрыться.</p>}
                <Button variant="green" disabled={busy} onClick={() => begin('revealSelf')}>
                  {group.reveal.outgoing.requested ? 'Принять запрос и раскрыться' : 'Раскрыться получателю'}
                </Button>
              </>}
          </> : <p>{group.closed ? 'Обмен закрыт до раскрытия.' : 'Откроется, когда все подтвердят покупку и получение подарков.'}</p>}
        </section>}

        {demo && group.recipient && !group.isGiftDay && organizer && <Button variant="ghost" onClick={() => onAction('demoDelivery')}>Открыть день вручения в демо</Button>}

        {group.recipient && group.isGiftDay && <section className="darker-beige-box">
          <h3>{group.choice ? (group.completed ? 'Обмен завершён' : 'Ты завершил участие') : 'День вручения'}</h3>
          {group.choice === 'reveal' && <p>Твой Тайный Санта — {group.santaName}.</p>}
          {group.choice === 'anonymous' && <p>Тайный Санта остался анонимным.</p>}
          {!group.choice && (group.received ? <div className="status-buttons-row">
            <Button variant="green" onClick={() => begin('reveal')}>Раскрыть своего Санту</Button>
            <Button variant="cream" onClick={() => begin('anonymous')}>Сохранить анонимность</Button>
          </div> : <p>Подтверди получение подарка, чтобы завершить участие.</p>)}
        </section>}

      </>}
      {organizer && (onCloseGroup || onDeleteGroup) && <div className="status-buttons-row">
        {onCloseGroup && group.status !== 'cancelled' && !group.closed && confirm !== 'close' &&
          <Button variant="ghost" disabled={busy} onClick={() => begin('close')}>Закрыть группу</Button>}
        {onDeleteGroup && confirm !== 'delete' &&
          <Button variant="ghost" disabled={busy} onClick={() => begin('delete')}>Удалить группу</Button>}
      </div>}
      {confirm && (confirm === 'delete' || (group.status !== 'cancelled' && !group.closed && (confirm !== 'draw' || waiting))) &&
        <section className="darker-beige-box" aria-label="Подтверждение" tabIndex={-1} ref={confirmation}>
          <p>{confirmations[confirm]}</p>
          <div className="status-buttons-row">
            <Button variant="red" disabled={busy} onClick={confirmAction}>Подтвердить</Button>
            <Button variant="cream" disabled={busy} onClick={() => { setConfirm(''); onClearError(); }}>Отмена</Button>
          </div>
        </section>}
      {feedback && <p role="status" className="saved-ok">{feedback}</p>}
    </div>
  );
}
