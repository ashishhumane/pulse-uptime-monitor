import { emailHtml } from "../notifications/email.ts";
import {
  randomBytes,
  createHash,
  scrypt,
  randomInt,
  createHmac,
} from "node:crypto";

import { prisma } from "../../database/prisma.ts";
import { transport } from "../../config/mail.ts";
export const random = () => randomBytes(32).toString("hex");
export const digest = (v: string) =>
  createHash("sha256").update(v).digest("hex");
export const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (e, key) => (e ? reject(e) : resolve(key)),
    ),
  );
export const resetProof = (uid: number, code: string) =>
  createHmac("sha256", process.env.OTP_SECRET!)
    .update("reset:" + uid + ":" + code)
    .digest("hex");
export function validPassword(p: unknown): p is string {
  return typeof p === "string" && p.length >= 12 && p.length <= 256;
}
export async function resetMail(email: string) {
  const user = await prisma.user.findFirst({
    where: { email, password_hash: { not: null } },
    select: { id: true },
  });
  if (!user) return;
  const now = Date.now(),
    code = String(randomInt(100000, 1000000)),
    proof = resetProof(user.id, code);
  await prisma.resetCode.deleteMany({
    where: {
      OR: [
        { expires: { lte: now } },
        { uid: user.id, expires: { lte: now + 540000 } },
      ],
    },
  });
  const created = await prisma.resetCode.createMany({
    data: [{ uid: user.id, proof, expires: now + 600000 }],
    skipDuplicates: true,
  });
  if (!created.count) return;
  try {
    await transport.sendMail({
      from: process.env.SMTP_FROM,
      to: { name: "", address: email },
      subject: "Reset your Pulse password",
      html: emailHtml(
        "Reset your Pulse password",
        "Your code expires in 10 minutes. Do not share it. If you did not request this code, ignore this email.",
        code,
      ),
      text:
        "Your password reset code is " +
        code +
        ". It expires in 10 minutes. Ignore this email if you did not request it.",
    });
  } catch {
    await prisma.resetCode.deleteMany({ where: { uid: user.id, proof } });
    throw Error();
  }
}
export async function replacePassword(
  id: number,
  password: string,
  previous: string,
  proof?: string,
) {
  const salt = random(),
    hash = salt + ":" + (await derive(password, salt)).toString("hex");
  const stale = new Error("Stale password reset");
  try {
    return await prisma.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id, password_hash: previous },
        data: { password_hash: hash },
      });
      const used = await tx.resetCode.deleteMany({
        where: {
          uid: id,
          ...(proof ? { proof, expires: { gt: Date.now() } } : {}),
        },
      });
      if (!changed.count || (proof && !used.count)) throw stale;
      await tx.session.deleteMany({ where: { uid: id } });
      return true;
    });
  } catch (e) {
    if (e === stale) return false;
    throw e;
  }
}
