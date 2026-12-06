import { mailTransport } from './mail.js';

const emailSubjects = {
  draw: 'Жеребьёвка проведена',
  message: 'Новое анонимное сообщение',
  gift: 'Приближается вручение подарков',
  gift_sent: 'Тайный Санта отправил тебе подарок',
};

export function emailDelivery(environment = process.env, request = fetch) {
  const { SANTA_PUBLIC_URL: url } = environment;
  const send = mailTransport(environment, request);
  if (url && (!URL.canParse(url) || new URL(url).protocol !== 'https:')) {
    throw new Error('SANTA_PUBLIC_URL должен быть HTTPS-адресом.');
  }

  return (job, signal) => {
    const subject = 'Тайный Санта · ' + emailSubjects[job.type];
    const text = 'Открой приложение «Тайный Санта», чтобы посмотреть уведомление.' + (url ? '\n' + url : '');
    return send({ id: job.id, kind: 'notification', email: job.email, subject, text }, signal);
  };
}

export function notificationJobs(store, deliver, {
  timeZone = process.env.SANTA_TIME_ZONE || 'Asia/Qyzylorda',
  now = Date.now,
  onDeliveryError = () => console.warn('Email notification delivery failed. A retry is scheduled.'),
} = {}) {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });

  return async function run(signal) {
    const currentTime = now();
    const parts = Object.fromEntries(formatter.formatToParts(currentTime).map(({ type, value }) => [type, value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    store.scheduleReminders(today, tomorrow, currentTime);
    for (let count = 0; count < 25 && !signal?.aborted; count++) {
      const job = store.claimEmail(now());
      if (!job) return;
      try {
        const preview = await deliver(job, signal);
        store.completeEmail(job, now(), preview);
      } catch {
        store.retryEmail(job, now());
        if (!signal?.aborted) onDeliveryError();
      }
    }
  };
}
