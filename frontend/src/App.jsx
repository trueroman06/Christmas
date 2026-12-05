import { useEffect, useState } from 'react';
import Home from './Home';
import Modal from './components/Modal/Modal';
import ErrorNotice from './components/Modal/ErrorNotice';
import AvatarMenu from './components/AvatarMenu/AvatarMenu';
import CreateGroupModal from './components/CreateGroupModal/CreateGroupModal';
import GroupsModal from './components/GroupsModal/GroupsModal';
import ParticipantModal from './components/ParticipantModal/ParticipantModal';
import Chats, { Conversation } from './components/Exchange/Chats';
import Notifications from './components/Exchange/Notifications';
import { actions, getUser, groupChats, groupSummaries, groupView, register, signIn, userNotifications } from './demo/exchange';
import { editDemo, getSession, readState, setSession, subscribeDemo } from './demo/storage';
import './App.css';

export default function App() {
  const [state, setState] = useState(readState);
  const [userId, setUserId] = useState(getSession);
  const [inviteCode, setInviteCode] = useState(() => new URLSearchParams(window.location.search).get('join'));
  const [navigation, setNavigation] = useState(() => {
    if (!inviteCode) return { screen: '' };
    return getUser(state, userId).isLoggedIn ? { screen: 'groups' } : { screen: 'profile', next: 'groups' };
  });
  const [error, setError] = useState('');
  const [, setClock] = useState(0);
  const user = getUser(state, userId);
  const groups = groupSummaries(state, userId);
  const notifications = userNotifications(state, userId);
  const unread = notifications.filter(({ read }) => !read).length;
  const room = groupView(state, userId, navigation.groupId);
  const screen = navigation.screen && navigation.screen !== 'profile' && !user.isLoggedIn
    ? 'profile'
    : navigation.screen;

  useEffect(() => subscribeDemo(setState), []);
  useEffect(() => {
    const timer = window.setInterval(() => setClock((count) => count + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  function go(target, details = {}) {
    setError('');
    setNavigation({ screen: target, ...details });
  }

  function open(target) {
    if (user.isLoggedIn) go(target);
    else go('profile', { next: target });
  }

  function perform(operation) {
    setError('');
    try {
      return operation() ?? true;
    } catch (failure) {
      setError(failure.message);
      return false;
    }
  }

  function mutate(operation, actorId, ...args) {
    return perform(() => {
      const update = editDemo(operation, actorId, ...args);
      setState(update.state);
      return update.result;
    });
  }

  function run(action, ...args) {
    return mutate(actions[action], userId, userId, ...args);
  }

  function startSession(id) {
    if (!id) return false;
    setSession(id);
    setUserId(id);
    go(navigation.next || (inviteCode ? 'groups' : ''));
    return true;
  }

  function endSession() {
    setSession(null);
    setUserId(null);
    go('');
  }

  function openGroup(groupId) {
    if (inviteCode) {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState(null, '', url);
      setInviteCode(null);
    }
    go('room', { groupId });
  }

  function openChat(groupId, chatId, backToRoom = false) {
    go('chats', { groupId, chatId, backToRoom });
  }

  function openNotice(entry) {
    if (!run('readNotification', entry.id)) return;
    if (entry.type === 'message') openChat(entry.groupId, entry.chatId, true);
    else openGroup(entry.groupId);
  }

  return (
    <Home user={user} onProfile={() => go('profile')} onOpen={open} demo unread={unread}>
      <Modal key={screen} isOpen={Boolean(screen)} onClose={() => go('')}>
        {screen === 'profile' && <AvatarMenu key={user.id || 'guest'} user={user}
          onRegister={(data) => startSession(mutate(register, null, data))}
          onSignIn={(email) => startSession(perform(() => signIn(readState(), email)))}
          onSave={(data) => run('editProfile', data)} onSignOut={endSession}
          onDelete={() => { if (run('deleteProfile')) endSession(); }} onClose={() => go('')}
        />}
        {screen === 'create' && <CreateGroupModal onCreated={(data) => run('createGroup', data)}
          onOpenGroup={openGroup} onClose={() => go('')}
        />}
        {screen === 'groups' && <GroupsModal groups={groups} initialCode={inviteCode} onSelectGroup={openGroup}
          onPreview={(code) => perform(() => actions.previewJoin(readState(), userId, code))}
          onJoin={(code) => { const id = run('joinGroup', code); if (id) openGroup(id); }}
        />}
        {screen === 'room' && <ParticipantModal key={navigation.groupId} group={room} demo
          onAction={(action, ...args) => run(action, navigation.groupId, ...args)}
          onSaveWishlist={(draft) => run('wishlist', navigation.groupId, draft)}
          onGiftStatus={(status) => run('giftStatus', navigation.groupId, status)}
          onOpenChats={(id) => openChat(navigation.groupId, id, true)} onBack={() => go('groups')}
          onClearError={() => setError('')}
        />}
        {screen === 'chats' && <Chats groups={groups} selection={navigation}
          chats={groupChats(state, userId, navigation.groupId)}
          onSelect={(groupId, chatId) => openChat(groupId, chatId, navigation.backToRoom)}
          renderConversation={(chat) => <Conversation key={chat.id} chat={chat} messages={chat.messages}
            onSend={(text) => run('sendMessage', navigation.groupId, chat.id, text)}
          />}
          onBack={navigation.backToRoom && room ? () => openGroup(room.id) : null}
        />}
        {screen === 'notifications' && <Notifications entries={notifications} onOpen={openNotice} />}
        {error && <ErrorNotice message={error} />}
      </Modal>
    </Home>
  );
}
