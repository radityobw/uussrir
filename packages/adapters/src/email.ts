import nodemailer from 'nodemailer';
import type { EmailAdapter } from './interfaces.js';
export { BrevoEmailAdapter, MemoryEmailAdapter, ResendEmailAdapter } from './http-email.js';

export class SmtpEmailAdapter implements EmailAdapter {
  private readonly transporter: nodemailer.Transporter;

  constructor(smtpUrl: string, private readonly defaultFrom: string) {
    this.transporter = nodemailer.createTransport(smtpUrl);
  }

  async send(msg: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
  }): Promise<{ messageId: string }> {
    const info = await this.transporter.sendMail({
      from: this.defaultFrom,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      replyTo: msg.replyTo,
    });
    return { messageId: info.messageId };
  }
}
