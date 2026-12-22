import type { Prisma } from "../../generated/prisma/client.ts";

export async function createSession(
  tx: Pick<Prisma.TransactionClient, "$queryRaw" | "session">,
  data: { uid: number; token: string; expires: number; device: string },
  previousToken: string,
  expectedHash?: string,
) {
  // Serialize sign-in with password changes and other logins for this user.
  const [user] = await tx.$queryRaw<
    { password_hash: string | null }[]
  >`SELECT password_hash FROM users WHERE id = ${data.uid} FOR UPDATE`;
  if (
    !user ||
    (expectedHash !== undefined && user.password_hash !== expectedHash)
  )
    return false;
  await tx.session.deleteMany({ where: { token: previousToken } });
  const old = await tx.session.findMany({
    where: { uid: data.uid },
    orderBy: [{ expires: "desc" }, { token: "asc" }],
    skip: 4,
    select: { token: true },
  });
  if (old.length)
    await tx.session.deleteMany({
      where: { uid: data.uid, token: { in: old.map((row) => row.token) } },
    });
  await tx.session.create({ data });
  return true;
}
