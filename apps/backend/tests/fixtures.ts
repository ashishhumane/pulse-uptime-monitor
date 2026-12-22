import { prisma } from "../src/database/prisma.ts";
export async function cleanup(email: string) {
  if (!email.endsWith("@example.test")) throw Error("Expected a test fixture");
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const uid = user.id;
    await prisma.$transaction([
      prisma.statusPage.deleteMany({ where: { uid } }),
      prisma.preference.deleteMany({ where: { uid } }),
      prisma.billing.deleteMany({ where: { uid } }),
      prisma.monitor.deleteMany({ where: { ownerId: uid } }),
      prisma.user.delete({ where: { id: uid } }),
    ]);
  }
  await prisma.pendingSignup.deleteMany({ where: { email } });
}
