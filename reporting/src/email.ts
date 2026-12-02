import { resolveSmtpFrom } from "@global-wcag/shared";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { sanitizePlainText } from "./sanitize.js";

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachment[];
}

export interface EmailAdapter {
  send(input: SendEmailInput): Promise<{ messageId: string; skipped?: boolean }>;
}

/** Logs email to console — for local/dev when SMTP is unset. */
export class ConsoleEmailAdapter implements EmailAdapter {
  async send(input: SendEmailInput): Promise<{ messageId: string; skipped: boolean }> {
    console.log(
      `[email:console] to=${input.to} subject=${input.subject} attachments=${input.attachments?.length ?? 0}`
    );
    console.log(input.text.slice(0, 500));
    return { messageId: `console-${Date.now()}`, skipped: true };
  }
}

export class SmtpEmailAdapter implements EmailAdapter {
  private transporter: Transporter;

  constructor(
    private readonly from: string,
    opts: {
      host: string;
      port: number;
      secure: boolean;
      user?: string;
      pass?: string;
    }
  ) {
    this.transporter = nodemailer.createTransport({
      host: opts.host,
      port: opts.port,
      secure: opts.secure,
      auth: opts.user ? { user: opts.user, pass: opts.pass } : undefined,
    });
  }

  async send(input: SendEmailInput): Promise<{ messageId: string }> {
    const info = await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: sanitizePlainText(input.subject, 180),
      text: input.text,
      html: input.html,
      attachments: input.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
        contentType: a.contentType,
      })),
    });
    return { messageId: String(info.messageId ?? `smtp-${Date.now()}`) };
  }
}

export function createEmailAdapterFromEnv(): EmailAdapter {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) {
    return new ConsoleEmailAdapter();
  }
  const from = resolveSmtpFrom();
  return new SmtpEmailAdapter(from, {
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "1" || process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER?.trim(),
    pass: process.env.SMTP_PASS,
  });
}

export const SCAN_EMAIL_DISCLAIMER =
  "This automated accessibility scan assists WCAG 2.2 evaluation. It does not prove legal conformance. " +
  "Manual verification, complete processes, and documented exceptions are required before any conformance claim.";
