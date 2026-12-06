import { useEffect, useRef, useState } from 'react';
import { avatarSource } from '../../api/client';
import Button from '../Button/Button';
import './AvatarMenu.css';

export default function AvatarMenu({ user, onRegister, onSignIn, onSave, onSignOut, onDelete, onClose, server = false, busy = false }) {
  const [mode, setMode] = useState(user.isLoggedIn ? 'profile' : 'register');
  const [nickname, setNickname] = useState(user.nickname === 'Гость' ? '' : user.nickname);
  const [contact, setContact] = useState(user.contact || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [avatarFile, setAvatarFile] = useState(undefined);
  const [preview, setPreview] = useState('');
  const fileInput = useRef(null);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function show(nextMode) {
    setError('');
    setChallenge(null);
    setCode('');
    setAvatarFile(undefined);
    setPreview('');
    setMode(nextMode);
  }

  function chooseAvatar(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Выбери фото JPEG, PNG или WebP размером до 1 МБ.');
      event.target.value = '';
      setAvatarFile(undefined);
      setPreview('');
      return;
    }
    setError('');
    setAvatarFile(file);
    setPreview(URL.createObjectURL(file));
  }

  async function authenticate(action, proof) {
    const result = action === 'login'
      ? await onSignIn(contact, password, rememberMe, proof)
      : await onRegister({ nickname, contact, ...(server ? { rememberMe } : { avatarUrl }), password, ...proof });
    if (result?.challengeId) {
      setChallenge({ id: result.challengeId, action });
      setCode('');
    } else if (!result && !challenge && action === 'register') {
      show('register');
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (mode !== 'login' && !nickname.trim()) {
      setError('Введи имя.');
      return;
    }
    setError('');
    if (mode === 'edit') {
      if (await onSave(server ? { nickname, avatarFile } : { nickname, avatarUrl })) show('profile');
    } else if (mode === 'login') {
      await authenticate('login');
    } else {
      show('confirm');
    }
  }

  const image = avatarFile === null ? '' : preview || avatarSource(user.avatarUrl);
  return (
    <div className="avatar-menu">
      <div className="avatar-menu__header">
        <div className="avatar-menu__circle">
          {image ? <img src={image} alt="" /> : <span aria-hidden="true">🎄</span>}
        </div>
        <div>
          <h2 className="avatar-menu__title">{user.isLoggedIn ? user.nickname : server ? 'Аккаунт' : 'Демо-профиль'}</h2>
          <p className="avatar-menu__sub">{user.contact || (server ? 'Вход по почте и паролю.' : 'Для демо подойдёт вымышленная почта.')}</p>
        </div>
      </div>
      {challenge ? (
        <form className="avatar-menu__form" onSubmit={(event) => {
          event.preventDefault();
          void authenticate(challenge.action, { challengeId: challenge.id, code });
        }}>
          <p>Введи шестизначный код, отправленный на {contact.trim()}.</p>
          <label className="field-label">
            Код из письма
            <input className="field-input" inputMode="numeric" autoComplete="one-time-code"
              disabled={busy} required pattern="[0-9]{6}" maxLength={6} value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
          </label>
          <Button type="submit" variant="green" disabled={busy}>Подтвердить код</Button>
          <Button variant="cream" disabled={busy} onClick={() => authenticate(challenge.action)}>Отправить снова</Button>
          <Button variant="ghost" disabled={busy} onClick={() => show(challenge.action)}>Назад</Button>
        </form>
      ) : mode === 'profile' ? (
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
          <Button variant="green" disabled={busy} onClick={() => authenticate('register')}>Подтвердить регистрацию</Button>
          <Button variant="cream" disabled={busy} onClick={() => show('register')}>Назад</Button>
        </div>
      ) : (
        <form className="avatar-menu__form" onSubmit={submit}>
          {!user.isLoggedIn && <div className="auth-tabs">
            <button type="button" disabled={busy} aria-pressed={mode === 'register'} className={'auth-tab ' + (mode === 'register' ? 'is-active' : '')} onClick={() => show('register')}>Регистрация</button>
            <button type="button" disabled={busy} aria-pressed={mode === 'login'} className={'auth-tab ' + (mode === 'login' ? 'is-active' : '')} onClick={() => show('login')}>Вход</button>
          </div>}
          {mode !== 'edit' && <label className="field-label">
            Электронная почта
            <input type="email" className="field-input" disabled={busy} maxLength={120} required value={contact} onChange={(event) => setContact(event.target.value)} />
          </label>}
          {server && mode !== 'edit' && <label className="field-label">
            Пароль
            <input type="password" className="field-input" disabled={busy} minLength={8} maxLength={128} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>}
          {server && mode !== 'edit' && <label className="flow-check">
            <input type="checkbox" checked={rememberMe} disabled={busy}
              onChange={(event) => setRememberMe(event.target.checked)} />
            Запомнить меня на 30 дней
          </label>}
          {mode !== 'login' && <>
            <label className="field-label">
              Имя
              <input className="field-input" maxLength={60} required value={nickname} onChange={(event) => setNickname(event.target.value)} />
            </label>
            {!server && <label className="field-label">
              Ссылка на аватар (необязательно)
              <input type="url" className="field-input" maxLength={1000} value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} />
            </label>}
            {server && mode === 'edit' && <>
              <label className="field-label">
                Фото профиля (JPEG, PNG или WebP, до 1 МБ)
                <input ref={fileInput} className="field-input" type="file" accept="image/jpeg,image/png,image/webp"
                  disabled={busy} onChange={chooseAvatar} />
              </label>
              {image && <Button variant="ghost" disabled={busy} onClick={() => {
                setError('');
                setAvatarFile(null);
                setPreview('');
                fileInput.current.value = '';
              }}>Удалить фото</Button>}
            </>}
          </>}
          {error && <p className="flow-error" role="alert">{error}</p>}
          <Button type="submit" variant="green" disabled={busy}>{mode === 'login' ? 'Войти' : mode === 'edit' ? 'Сохранить' : 'Продолжить'}</Button>
          {mode === 'edit' && <Button variant="cream" disabled={busy} onClick={() => show('profile')}>Отмена</Button>}
        </form>
      )}
    </div>
  );
}
