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

export class MemoryEmailAdapter implements EmailAdapter {
  public readonly sent: Array<{ to: string; subject: string; text: string }> = [];

  async send(msg: { to: string; subject: string; html: string; text: string }): Promise<{ messageId: string }> {
    this.sent.push({ to: msg.to, subject: msg.subject, text: msg.text });
    return { messageId: `mem_${this.sent.length}` };
  }
}
