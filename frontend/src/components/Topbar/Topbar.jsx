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
          <img src={user.avatarUrl} alt={user.nickname || 'Аватар'} />
        ) : (
          <span className="topbar-avatar-emoji">🎅</span>
        )}
        <span className="topbar-avatar-dot">{user.isLoggedIn ? '✓' : '+'}</span>
      </button>
    </header>
  );
}