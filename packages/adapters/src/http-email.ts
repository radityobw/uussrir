import type { EmailAdapter } from './interfaces.js';

export class ResendEmailAdapter implements EmailAdapter {
  constructor(private readonly apiKey: string, private readonly defaultFrom: string) {}

  async send(msg: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
  }): Promise<{ messageId: string }> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.defaultFrom,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend API error (${res.status})`);
    }
    const json = (await res.json()) as { id: string };
    return { messageId: json.id };
  }
}

function parseMailboxAddress(raw: string): { email: string; name?: string } {
  const trimmed = raw.trim();
  const angleMatch = trimmed.match(/^(.*?)<([^<>]+)>$/);
  if (angleMatch) {
    const name = angleMatch[1].trim().replace(/^["']|["']$/g, '');
    const email = angleMatch[2].trim();
    return name ? { email, name } : { email };
  }
  return { email: trimmed };
}

export class BrevoEmailAdapter implements EmailAdapter {
  constructor(private readonly apiKey: string, private readonly defaultFrom: string) {}

  async send(msg: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
  }): Promise<{ messageId: string }> {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'api-key': this.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: parseMailboxAddress(this.defaultFrom),
        to: [parseMailboxAddress(msg.to)],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
        ...(msg.replyTo ? { replyTo: parseMailboxAddress(msg.replyTo) } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Brevo API error (${res.status})`);
    }
    const json = (await res.json()) as { messageId?: string };
    return { messageId: json.messageId || 'brevo_sent' };
  }
}

export class MemoryEmailAdapter implements EmailAdapter {
  public readonly sent: Array<{ to: string; subject: string; text: string }> = [];

  async send(msg: { to: string; subject: string; html: string; text: string }): Promise<{ messageId: string }> {
    this.sent.push({ to: msg.to, subject: msg.subject, text: msg.text });
    return { messageId: `mem_${this.sent.length}` };
  }
}
