import "./environment.ts";
import nodemailer from "nodemailer";
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
const port = Number(SMTP_PORT || (SMTP_HOST ? 587 : 1025));
export const transport = nodemailer.createTransport({
  socketTimeout: 30000,
  connectionTimeout: 15000,
  host: SMTP_HOST || "127.0.0.1",
  port,
  secure: port === 465,
  requireTLS: port !== 465 && port !== 1025,
  ignoreTLS: SMTP_HOST === "127.0.0.1" && port === 1025,
  auth:
    SMTP_USER && !(SMTP_HOST === "127.0.0.1" && port === 1025)
      ? { user: SMTP_USER, pass: SMTP_PASSWORD }
      : undefined,
});
