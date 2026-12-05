import { useEffect, useRef, useState } from 'react';
import { santaApi } from './api/client';
import Chats, { Conversation } from './components/Exchange/Chats';
import ErrorNotice from './components/Modal/ErrorNotice';

const pollInterval = 3_000;
const emptyHistory = { messages: [], olderCursor: null, loaded: false };

export default function ServerChats({ groups, selection, onSelect, onBack }) {
  const [result, setResult] = useState(null);
  const { groupId } = selection;
  const group = groups.find(({ id }) => id === groupId);
  const historyRevision = group?.historyRevision ?? 0;

  useEffect(() => {
    if (!groupId) return;
    const controller = new AbortController();
    santaApi.getGroupChats(groupId, controller.signal).then((chats) => {
      if (!controller.signal.aborted) setResult({ groupId, historyRevision, chats });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ groupId, historyRevision, chats: [], error: error.message });
    });
    return () => controller.abort();
  }, [groupId, historyRevision]);

  const selected = result?.groupId === groupId && result?.historyRevision === historyRevision ? result : null;
  return <>
    <Chats groups={groups} selection={selection} chats={selected?.chats ?? []}
      loading={Boolean(groupId && !selected)} onSelect={onSelect} onBack={onBack}
      renderConversation={(chat) => <ServerConversation key={chat.id}
        chat={chat} readOnly={Boolean(group?.closed)}
      />}
    />
    {selected?.error && <ErrorNotice message={selected.error} />}
  </>;
}

function ServerConversation({ chat, readOnly }) {
  const [history, setHistory] = useState(emptyHistory);
  const [historyError, setHistoryError] = useState(null);
  const [actionError, setActionError] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const polling = useRef(null);
  const lastAttempt = useRef(null);
  const { id: chatId } = chat;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let latestId;
    let fetching = false;

    async function refresh() {
      if (document.hidden || signal.aborted || fetching) return;
      fetching = true;
      try {
        const cursor = latestId;
        const page = await santaApi.getChatMessages(chatId, { after: cursor, signal });
        if (signal.aborted) return;
        latestId = page.messages.at(-1)?.id ?? cursor;
        setHistoryError(null);
        setHistory((current) => {
          if (!cursor) return { ...page, loaded: true };
          if (!page.messages.length) return current;
          return { ...current, messages: [...current.messages, ...page.messages] };
        });
      } catch (error) {
        if (!signal.aborted) setHistoryError(error);
      } finally {
        fetching = false;
      }
    }

    polling.current = { refresh, signal };
    refresh();
    const timer = window.setInterval(refresh, pollInterval);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      polling.current = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [chatId]);

  async function loadOlder() {
    if (!history.olderCursor || loadingOlder) return;
    const signal = polling.current?.signal;
    setLoadingOlder(true);
    setActionError('');
    try {
      const page = await santaApi.getChatMessages(chatId, { before: history.olderCursor, signal });
      if (signal?.aborted) return;
      setHistory((current) => ({
        ...current, olderCursor: page.olderCursor, messages: [...page.messages, ...current.messages],
      }));
    } catch (error) {
      if (!signal?.aborted) setActionError(error.message);
    } finally {
      if (!signal?.aborted) setLoadingOlder(false);
    }
  }

  async function send(text) {
    const content = text.trim();
    if (!content || sending) return false;
    if (lastAttempt.current?.content !== content) {
      lastAttempt.current = { content, requestId: crypto.randomUUID() };
    }
    setSending(true);
    setActionError('');
    try {
      await santaApi.sendChatMessage(chatId, content, lastAttempt.current.requestId);
      lastAttempt.current = null;
      polling.current?.refresh();
      return true;
    } catch (error) {
      setActionError(error.message);
      return false;
    } finally {
      setSending(false);
    }
  }

  const unavailable = [401, 404].includes(historyError?.status);
  const error = historyError?.message || actionError;
  return <>
    <Conversation chat={chat} messages={unavailable ? [] : history.messages} onSend={send}
      loading={!history.loaded && !historyError} sending={sending}
      unavailable={unavailable} loadingOlder={loadingOlder}
      readOnly={readOnly}
      onLoadOlder={!unavailable && history.olderCursor ? loadOlder : undefined}
    />
    {error && <ErrorNotice message={error} />}
  </>;
}
