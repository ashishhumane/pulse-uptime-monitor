import { emailHtml } from "./email.ts";
const env = process.env;
// Provider credentials alone must never activate a delivery channel.
export function channels(): string[] {
  return ["Email"];
}

export async function dispatch(
  channel: string,
  email: string,
  subject: string,
  text: string,
  deliveryId?: string,
) {
  if (!channels().includes(channel)) throw Error("Unavailable channel");
  if (channel === "Email" || channel === "Copies") {
    if (!env.SMTP_HOST || !env.SMTP_FROM)
      throw Error("Missing SMTP configuration");
    const { transport } = await import("../../config/mail.ts");
    await transport.sendMail({
      from: env.SMTP_FROM,
      ...(deliveryId ? { messageId: "<" + deliveryId + "@pulse.local>" } : {}),
      ...(channel === "Email" ? { to: email } : { bcc: env.ALERT_CC }),
      subject,
      html: emailHtml(subject, text),
      text,
    });
    return;
  }
  let url = env[channel.toUpperCase() + "_URL"] || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  let body = JSON.stringify({ text });
  if (channel === "Discord")
    body = JSON.stringify({ content: text, allowed_mentions: { parse: [] } });
  if (channel === "Webhook") body = JSON.stringify({ subject, text });
  if (channel === "Telegram") {
    url =
      "https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage";
    body = JSON.stringify({ text, chat_id: env.TELEGRAM_CHAT_ID });
  }
  if (channel === "SMS") {
    url =
      "https://api.twilio.com/2010-04-01/Accounts/" +
      env.TWILIO_SID +
      "/Messages.json";
    headers.Authorization =
      "Basic " +
      Buffer.from(env.TWILIO_SID + ":" + env.TWILIO_TOKEN).toString("base64");
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams({
      From: env.TWILIO_FROM!,
      To: env.TWILIO_TO!,
      Body: text,
    }).toString();
  }
  if (new URL(url).protocol !== "https:") throw Error("HTTPS required");
  const response = await fetch(url, {
    method: "POST",
    body,
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  await response.body?.cancel();
  if (!response.ok) throw Error("Provider rejected delivery");
}
