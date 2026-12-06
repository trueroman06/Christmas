export function mailTransport(environment = process.env, request = fetch) {
  const mode = environment.SANTA_EMAIL_MODE || 'capture';
  const { RESEND_API_KEY: resendKey, BREVO_API_KEY: brevoKey, SANTA_EMAIL_FROM: from } = environment;
  if (!['capture', 'resend', 'brevo'].includes(mode)) throw new Error('SANTA_EMAIL_MODE: укажи capture, resend или brevo.');
  if (mode === 'resend' && (!resendKey || !from)) throw new Error('Для Resend нужны RESEND_API_KEY и SANTA_EMAIL_FROM.');
  if (mode === 'brevo' && (!brevoKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from ?? ''))) {
    throw new Error('Для Brevo нужны BREVO_API_KEY и SANTA_EMAIL_FROM с адресом подтверждённого отправителя.');
  }

  return async ({ id, kind, email, subject, text }, signal) => {
    if (mode === 'capture') return subject + '\n\n' + text;
    const brevo = mode === 'brevo';
    const timeout = AbortSignal.timeout(10_000);
    const response = await request(brevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(brevo ? { 'api-key': brevoKey } : {
          Authorization: 'Bearer ' + resendKey,
          'Idempotency-Key': 'santa-' + kind + '/' + id,
        }),
      },
      body: JSON.stringify(brevo ? {
        sender: { email: from, name: 'Тайный Санта' },
        to: [{ email }],
        subject,
        textContent: text,
        headers: { idempotencyKey: id },
      } : { from, to: [email], subject, text }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (brevo && response.status === 400) {
      const error = await response.json().catch(() => null);
      if (error?.code === 'duplicate_parameter' && error.message?.includes('idempotency')) return null;
    } else {
      await response.body?.cancel();
    }
    if (!response.ok) throw new Error('Email provider returned HTTP ' + response.status);
    return null;
  };
}
