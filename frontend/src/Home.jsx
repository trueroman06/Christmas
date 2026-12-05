import Scene from './components/Scene/Scene';
import Garland from './components/Garland/Garland';
import Topbar from './components/Topbar/Topbar';
import Button from './components/Button/Button';

export default function Home({ user, onProfile, onOpen, demo = false, unread = 0, children }) {
  return (
    <div className="home-shell">
      <Scene />
      <Topbar user={user} onAvatarClick={onProfile} />
      <main className="home-center-stage">
        <div className="home-menu-box">
          <Garland />
          <h1 className="home-title">Тайный Санта</h1>
          <div className="home-actions">
            <Button variant="cream" onClick={() => onOpen('chats')}>Чаты</Button>
            <Button variant="cream" onClick={() => onOpen('groups')}>Мои группы</Button>
            <Button variant="cream" onClick={() => onOpen('create')}>Создать группу</Button>
            <Button variant="cream" onClick={() => onOpen('notifications')}>Уведомления{unread ? ' (' + unread + ')' : ''}</Button>
          </div>
          {demo && <p className="demo-note">Демо · данные хранятся в этом браузере</p>}
        </div>
      </main>
      {children}
    </div>
  );
}
