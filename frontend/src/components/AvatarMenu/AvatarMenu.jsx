import { useState } from 'react';
import Button from '../Button/Button';
import './AvatarMenu.css';

export default function AvatarMenu({ user, onRegister, onSignIn, onSave, onSignOut, onDelete, onClose, server = false, busy = false }) {
  const [mode, setMode] = useState(user.isLoggedIn ? 'profile' : 'register');
  const [nickname, setNickname] = useState(user.nickname === 'Гость' ? '' : user.nickname);
  const [contact, setContact] = useState(user.contact || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  function show(nextMode) {
    setError('');
    setMode(nextMode);
  }

  async function submit(event) {
    event.preventDefault();
    if (mode !== 'login' && !nickname.trim()) {
      setError('Введи имя.');
      return;
    }
    setError('');
    if (mode === 'edit') {
      if (await onSave({ nickname, avatarUrl })) show('profile');
    } else if (mode === 'login') {
      onSignIn(contact, password);
    } else {
      show('confirm');
    }
  }

  return (
    <div className="avatar-menu">
      <div className="avatar-menu__header">
        <div className="avatar-menu__circle">
          {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : <span aria-hidden="true">🎄</span>}
        </div>
        <div>
          <h2 className="avatar-menu__title">{user.isLoggedIn ? user.nickname : server ? 'Аккаунт' : 'Демо-профиль'}</h2>
          <p className="avatar-menu__sub">{user.contact || (server ? 'Вход по почте и паролю.' : 'Для демо подойдёт вымышленная почта.')}</p>
        </div>
      </div>
      {mode === 'profile' ? (
        <div className="avatar-menu__info-box">
          <Button variant="cream" onClick={() => show('edit')}>Редактировать профиль</Button>
          <Button variant="ghost" disabled={busy} onClick={onSignOut}>Выйти</Button>
          <Button variant="red" onClick={() => show('delete')}>Удалить аккаунт</Button>
          <Button variant="green" onClick={onClose}>Готово</Button>
        </div>
      ) : mode === 'delete' ? (
        <div className="avatar-menu__info-box">
          <p>{server
            ? 'Удалить аккаунт? Если в созданной тобой группе остались участники, один из них станет организатором. История жеребьёвки останется доступной с обезличенным профилем.'
            : 'Удалить демо-профиль? Твои группы будут удалены, а начатый обмен в чужих группах будет отменён.'}</p>
          <Button variant="red" disabled={busy} onClick={onDelete}>Подтвердить удаление</Button>
          <Button variant="cream" onClick={() => show('profile')}>Отмена</Button>
        </div>
      ) : mode === 'confirm' ? (
        <div className="avatar-menu__info-box">
          <p>Создать {server ? 'аккаунт' : 'демо-профиль'} «{nickname.trim()}» с почтой {contact.trim()}?</p>
          <Button variant="green" disabled={busy} onClick={async () => {
            if (!await onRegister({ nickname, contact, avatarUrl, password })) show('register');
          }}>Подтвердить регистрацию</Button>
          <Button variant="cream" onClick={() => show('register')}>Назад</Button>
        </div>
      ) : (
        <form className="avatar-menu__form" onSubmit={submit}>
          {!user.isLoggedIn && <div className="auth-tabs">
            <button type="button" aria-pressed={mode === 'register'} className={'auth-tab ' + (mode === 'register' ? 'is-active' : '')} onClick={() => show('register')}>Регистрация</button>
            <button type="button" aria-pressed={mode === 'login'} className={'auth-tab ' + (mode === 'login' ? 'is-active' : '')} onClick={() => show('login')}>Вход</button>
          </div>}
          {mode !== 'edit' && <label className="field-label">
            Электронная почта
            <input type="email" className="field-input" maxLength={120} required value={contact} onChange={(event) => setContact(event.target.value)} />
          </label>}
          {server && mode !== 'edit' && <label className="field-label">
            Пароль
            <input type="password" className="field-input" minLength={8} maxLength={128} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>}
          {mode !== 'login' && <>
            <label className="field-label">
              Имя
              <input className="field-input" maxLength={60} required value={nickname} onChange={(event) => setNickname(event.target.value)} />
            </label>
            <label className="field-label">
              Ссылка на аватар (необязательно)
              <input type="url" className="field-input" maxLength={1000} value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} />
            </label>
          </>}
          {error && <p className="flow-error" role="alert">{error}</p>}
          <Button type="submit" variant="green" disabled={busy}>{mode === 'login' ? 'Войти' : mode === 'edit' ? 'Сохранить' : 'Продолжить'}</Button>
          {mode === 'edit' && <Button variant="cream" onClick={() => show('profile')}>Отмена</Button>}
        </form>
      )}
    </div>
  );
}
