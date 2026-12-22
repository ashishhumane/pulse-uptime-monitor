import { emailHtml } from "../notifications/email.ts";
import { randomInt, createHmac, randomUUID } from "node:crypto";
import { transport } from "../../config/mail.ts";

import { prisma } from "../../database/prisma.ts";
const { OTP_SECRET, SMTP_FROM, SMTP_HOST } = process.env;
if (!OTP_SECRET || OTP_SECRET.length < 32)
  throw Error("Set OTP_SECRET in .env (32+ random characters)");
const proof = (challenge: string, code: string) =>
  createHmac("sha256", OTP_SECRET)
    .update(challenge + code)
    .digest("hex");
export async function issue(email: string, hash: string) {
  if (!SMTP_HOST || !SMTP_FROM)
    throw Error("Configure SMTP_HOST and SMTP_FROM");
  const challenge = randomUUID(),
    code = String(randomInt(100000, 1000000)),
    now = Date.now();
  await prisma.pendingSignup.deleteMany({
    where: {
      OR: [
        { expires: { lte: now } },
        { email, expires: { lte: now + 540000 } },
      ],
    },
  });
  try {
    await prisma.pendingSignup.create({
      data: {
        email,
        challenge,
        proof: proof(challenge, code),
        password_hash: hash,
        expires: now + 600000,
      },
    });
  } catch (e: any) {
    if (e.code === "P2002") return null;
    throw e;
  }
  try {
    await transport.sendMail({
      from: SMTP_FROM || "Pulse <verify@pulse.test>",
      to: { name: "", address: email },
      subject: "Verify your Pulse account",
      html: emailHtml(
        "Verify your Pulse account",
        "Your code expires in 10 minutes. Do not share it. If you did not request this code, ignore this email.",
        code,
      ),
      text:
        "Your Pulse verification code is " +
        code +
        ". It expires in 10 minutes. If you did not request this code, ignore this email.",
    });
    return challenge;
  } catch {
    await prisma.pendingSignup.deleteMany({ where: { challenge } });
    throw Error("Mail delivery failed");
  }
}
export async function verify(challenge: string, code: string) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.pendingSignup.updateMany({
      where: { challenge, expires: { gt: Date.now() }, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    });
    if (!attempt.count) return;
    const pending = await tx.pendingSignup.findUnique({
      where: {
        challenge,
        proof: proof(challenge, code),
        expires: { gt: Date.now() },
      },
    });
    if (!pending?.password_hash) return;
    await tx.pendingSignup.delete({ where: { challenge } });
    const user = await tx.user.create({
      data: { email: pending.email, password_hash: pending.password_hash },
    });
    return user.id;
  });
}
