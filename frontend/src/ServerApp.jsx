import { useEffect, useState } from 'react';
import Home from './Home';
import ServerChats from './ServerChats';
import { clearSessionToken, santaApi, sessionToken, setSessionToken, watchSession } from './api/client';
import AvatarMenu from './components/AvatarMenu/AvatarMenu';
import CreateGroupModal from './components/CreateGroupModal/CreateGroupModal';
import Notifications from './components/Exchange/Notifications';
import GroupsModal from './components/GroupsModal/GroupsModal';
import ErrorNotice from './components/Modal/ErrorNotice';
import Modal from './components/Modal/Modal';
import ParticipantModal from './components/ParticipantModal/ParticipantModal';
import './App.css';

const guest = { nickname: 'Гость', avatarUrl: '', isLoggedIn: false };
const loggedIn = (profile) => ({ ...profile, isLoggedIn: true });
const displayGroup = (group) => ({ ...group, budget: group.budget / 100 });
const emptyInbox = { entries: [], unreadCount: 0 };

export default function ServerApp() {
  const [inviteCode, setInviteCode] = useState(() => new URLSearchParams(location.search).get('join'));
  const [user, setUser] = useState(guest);
  const [restoring, setRestoring] = useState(() => Boolean(sessionToken()));
  const [navigation, setNavigation] = useState(() => ({ screen: inviteCode ? 'groups' : '' }));
  const [groups, setGroups] = useState([]);
  const [room, setRoom] = useState(null);
  const [inbox, setInbox] = useState(emptyInbox);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { screen: target, groupId } = navigation;
  const screen = target && !user.isLoggedIn ? 'profile' : target;

  useEffect(() => watchSession(() => {
    setUser(guest);
    setGroups([]);
    setRoom(null);
    setInbox(emptyInbox);
    setError('Сессия закончилась. Войди снова.');
  }), []);

  useEffect(() => {
    if (!sessionToken()) return;
    let active = true;
    santaApi.getMe().then((profile) => {
      if (active) setUser(loggedIn(profile));
    }).catch((failure) => {
      if (!active) return;
      if (failure.code !== 'UNAUTHENTICATED') {
        setError(failure.status ? failure.message : 'Не удалось проверить сессию. Обнови страницу и попробуй снова.');
      }
    }).finally(() => {
      if (active) setRestoring(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user.id || busy || !['groups', 'room', 'chats'].includes(screen)) return;
    let active = true;
    let loading = false;
    async function refresh() {
      if (document.hidden || loading) return;
      loading = true;
      try {
        if (screen === 'room') {
          const group = await santaApi.getGroupById(groupId);
          if (active) setRoom(displayGroup(group));
        } else {
          const list = await santaApi.getMyGroups();
          if (active) setGroups(list.map(displayGroup));
        }
      } catch (failure) {
        if (!active) return;
        if (failure.code === 'UNAUTHENTICATED') return;
        if (screen === 'room' && failure.status === 404) {
          setRoom(null);
          setNavigation({ screen: 'groups' });
        }
        setError(failure.message);
      } finally {
        loading = false;
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 3_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user.id, screen, groupId, busy]);

  useEffect(() => {
    if (!user.id || busy) return;
    const controller = new AbortController();
    let loading = false;
    async function refreshInbox() {
      if (document.hidden || loading || controller.signal.aborted) return;
      loading = true;
      try {
        const updated = await santaApi.getNotifications(controller.signal);
        if (!controller.signal.aborted) setInbox(updated);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.code === 'UNAUTHENTICATED') return;
        if (screen === 'notifications') setError(failure.message);
      } finally {
        loading = false;
      }
    }
    refreshInbox();
    const timer = window.setInterval(refreshInbox, 5_000);
    document.addEventListener('visibilitychange', refreshInbox);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshInbox);
    };
  }, [user.id, screen, busy]);

  function go(next, details = {}) {
    setError('');
    setNavigation({ screen: next, ...details });
  }

  async function perform(operation) {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      return await operation() ?? true;
    } catch (failure) {
      setError(failure.status ? failure.message : 'Локальный сервер недоступен. Проверь запуск backend.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startSession(operation, rememberMe = false) {
    return perform(async () => {
      const { token, user: profile, challengeId } = await operation();
      if (challengeId) return { challengeId };
      setSessionToken(token, rememberMe);
      setInbox(emptyInbox);
      setUser(loggedIn(profile));
      go(target === 'profile' ? (inviteCode ? 'groups' : '') : target);
    });
  }

  function endSession(operation) {
    return perform(async () => {
      const token = sessionToken();
      await operation();
      clearSessionToken(token);
      setUser(guest);
      setGroups([]);
      setRoom(null);
      setInbox(emptyInbox);
      go('');
    });
  }

  function openGroup(id) {
    if (inviteCode) {
      const url = new URL(location.href);
      url.searchParams.delete('join');
      history.replaceState(null, '', url);
      setInviteCode(null);
    }
    go('room', { groupId: id });
  }

  function openChat(groupId, chatId, backToRoom = false) {
    go('chats', { groupId, chatId, backToRoom });
  }

  function openNotice(entry) {
    return perform(async () => {
      if (!entry.read) {
        await santaApi.readNotification(entry.id);
        setInbox((current) => ({
          entries: current.entries.map((notice) => notice.id === entry.id ? { ...notice, read: true } : notice),
          unreadCount: Math.max(0, current.unreadCount - 1),
        }));
      }
      if (entry.type === 'message') openChat(entry.groupId, entry.chatId, true);
      else openGroup(entry.groupId);
    });
  }

  function saveWishlist(draft) {
    return perform(async () => {
      const wishlist = await santaApi.saveWishlist(groupId, draft);
      setRoom((current) => current?.id === groupId ? { ...current, wishlist } : current);
    });
  }

  function markGift(status) {
    return perform(async () => {
      const mark = status === 'purchased' ? santaApi.markGiftPurchased : santaApi.markGiftReceived;
      const updated = await mark(groupId);
      setRoom((current) => current?.id === groupId ? { ...current, ...updated } : current);
    });
  }

  function changeReveal(action) {
    return perform(async () => {
      const update = action === 'request' ? santaApi.requestReveal : santaApi.revealToRecipient;
      const { reveal } = await update(groupId);
      setRoom((current) => current?.id === groupId ? { ...current, reveal } : current);
    });
  }

  function closeGroup() {
    return perform(async () => {
      const { closed } = await santaApi.closeGroup(groupId);
      setRoom((current) => current?.id === groupId
        ? { ...current, closed, inviteCode: null, exclusions: [] }
        : current);
      setGroups((current) => current.map((group) => group.id === groupId ? { ...group, closed } : group));
    });
  }

  function deleteGroup() {
    return perform(async () => {
      await santaApi.deleteGroup(groupId);
      setRoom(null);
      setGroups((current) => current.filter(({ id }) => id !== groupId));
      go('groups');
    });
  }

  function groupAction(action, pairs, remove) {
    if (action === 'draw') {
      return perform(async () => {
        const { status } = await santaApi.runDraw(groupId);
        setRoom((current) => current?.id === groupId
          ? { ...current, status, exclusions: [], inviteCode: null }
          : current);
      });
    }
    if (action === 'exclusion') {
      return perform(async () => {
        const { exclusions } = await santaApi.editExclusions(groupId, pairs, remove ? 'remove' : 'add');
        setRoom((current) => current?.id === groupId ? { ...current, exclusions } : current);
      });
    }
  }

  return (
    <Home user={user} onProfile={() => go('profile')} onOpen={go} unread={user.id ? inbox.unreadCount : 0}>
      <Modal key={screen} isOpen={Boolean(screen) && !restoring} onClose={() => { if (!busy) go(''); }}>
        {screen === 'profile' && <AvatarMenu key={user.id || 'guest'} user={user} server busy={busy}
          onRegister={(data) => startSession(() => santaApi.register(data), data.rememberMe)}
          onSignIn={(email, password, rememberMe, proof) =>
            startSession(() => santaApi.signIn(email, password, rememberMe, proof), rememberMe)}
          onSave={(data) => perform(async () => setUser(loggedIn(await santaApi.updateMe(data))))}
          onSignOut={() => endSession(santaApi.signOut)} onDelete={() => endSession(santaApi.deleteMe)}
          onClose={() => go('')}
        />}
        {screen === 'create' && <CreateGroupModal busy={busy}
          onCreated={(data) => perform(() => santaApi.createGroup({ ...data, budget: Math.round(data.budget * 100) }))}
          onOpenGroup={openGroup} onClose={() => go('')}
        />}
        {screen === 'groups' && <GroupsModal groups={groups} initialCode={inviteCode} busy={busy}
          onSelectGroup={openGroup}
          onPreview={(code) => perform(() => santaApi.previewInvitation(code))}
          onJoin={(code) => perform(async () => {
            const group = await santaApi.joinGroupByCode(code);
            setRoom(displayGroup(group));
            openGroup(group.id);
          })}
        />}
        {screen === 'room' && (room?.id === groupId
          ? <ParticipantModal key={groupId} group={room} onBack={() => go('groups')} busy={busy}
              onAction={groupAction} onSaveWishlist={saveWishlist} onClearError={() => setError('')}
              onGiftStatus={markGift}
              onReveal={changeReveal}
              onCloseGroup={closeGroup}
              onDeleteGroup={deleteGroup}
              onOpenChats={(chatId) => openChat(groupId, chatId, true)}
            />
          : <p role="status">Загружаем комнату…</p>)}
        {screen === 'chats' && <ServerChats groups={groups} selection={navigation}
          onSelect={(id, chatId) => openChat(id, chatId, navigation.backToRoom)}
          onBack={navigation.backToRoom && groupId ? () => openGroup(groupId) : undefined}
        />}
        {screen === 'notifications' && <Notifications entries={inbox.entries} onOpen={openNotice} busy={busy} />}
        {error && <ErrorNotice message={error} />}
      </Modal>
    </Home>
  );
}
