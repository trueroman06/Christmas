import { avatarSource } from '../../api/client';
import './Topbar.css';

export default function Topbar({ user, onAvatarClick }) {
  return (
    <header className="topbar">
      <button
        type="button"
        className="topbar-avatar-btn"
        onClick={onAvatarClick}
        aria-label="Меню профиля и регистрации"
      >
        {user.avatarUrl ? (
          <img src={avatarSource(user.avatarUrl)} alt={user.nickname || 'Аватар'} />
        ) : (
          <svg className="topbar-avatar-santa" viewBox="0 0 64 64" aria-hidden="true"><path d="M12 28 Q8 18 18 12 Q27 4 39 12 Q47 18 48 30" fill="#c02837" stroke="#ffda92" strokeWidth="2.5" strokeLinejoin="round"/><path d="M33 12 Q47 9 51 23 L46 28 Q40 18 33 12" fill="#961b27" stroke="#ffda92" strokeWidth="1.5"/><circle cx="51" cy="24" r="6" fill="#fffaf2"/><rect x="10" y="25" width="39" height="10" rx="5" fill="#fffaf2"/><ellipse cx="30" cy="40" rx="17" ry="14" fill="#f5c4a0"/><path d="M13 40 Q8 44 13 51 Q14 58 22 58 Q30 66 38 58 Q49 58 48 50 Q54 43 46 39 Q41 47 30 45 Q19 47 13 40" fill="#fffaf2"/><path d="M19 39 Q22 35 25 39 M35 39 Q38 35 41 39" fill="none" stroke="#57372b" strokeWidth="2.5" strokeLinecap="round"/><path d="M30 44 Q22 39 18 46 Q25 50 30 46 Q35 50 42 46 Q38 39 30 44" fill="#fffaf2"/><circle cx="30" cy="43" r="3.6" fill="#e99881"/></svg>
        )}
        <span className="topbar-avatar-dot">{user.isLoggedIn ? '✓' : '+'}</span>
      </button>
    </header>
  );
}
