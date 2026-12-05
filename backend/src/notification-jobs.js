const emailSubjects = {
  draw: 'Жеребьёвка проведена',
  message: 'Новое анонимное сообщение',
  gift: 'Приближается вручение подарков',
};

export function emailDelivery(environment = process.env, request = fetch) {
  const mode = environment.SANTA_EMAIL_MODE || 'capture';
  const { RESEND_API_KEY: key, SANTA_EMAIL_FROM: from, SANTA_PUBLIC_URL: url } = environment;
  if (!['capture', 'resend'].includes(mode)) throw new Error('SANTA_EMAIL_MODE: укажи capture или resend.');
  if (mode === 'resend' && (!key || !from)) throw new Error('Для email нужны RESEND_API_KEY и SANTA_EMAIL_FROM.');
  if (url && (!URL.canParse(url) || new URL(url).protocol !== 'https:')) {
    throw new Error('SANTA_PUBLIC_URL должен быть HTTPS-адресом.');
  }

  return async (job, signal) => {
    const subject = 'Тайный Санта · ' + emailSubjects[job.type];
    const text = 'Открой приложение «Тайный Санта», чтобы посмотреть уведомление.' + (url ? '\n' + url : '');
    if (mode === 'capture') return subject + '\n\n' + text;

    const timeout = AbortSignal.timeout(10_000);
    const response = await request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'santa-notification/' + job.id,
      },
      body: JSON.stringify({ from, to: [job.email], subject, text }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Email provider returned HTTP ' + response.status);
    }
    await response.body?.cancel();
    return null;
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
