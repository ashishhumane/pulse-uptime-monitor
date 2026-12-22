import Stripe from "stripe";
import { prisma } from "../../database/prisma.ts";
import type { Options } from "@pulse/shared/monitor";
const env = process.env;
export const price = env.STRIPE_PRICE_ID,
  secret = env.STRIPE_WEBHOOK_SECRET;
export const stripe =
  env.STRIPE_SECRET_KEY?.startsWith("sk_test_") && price && secret
    ? new Stripe(env.STRIPE_SECRET_KEY)
    : null;
export async function plan(uid: number) {
  const b = await prisma.billing.findUnique({ where: { uid } });
  const paid = !!b?.active;
  const limits = paid
    ? { max: Number(env.PRO_MONITORS || 100), min: 60 }
    : {
        max: Number(env.FREE_MONITORS || 5),
        min: Number(env.FREE_MIN_SECONDS || 300),
      };
  return {
    enabled: !!stripe,
    name: !stripe ? "Local" : paid ? "Pro" : "Free",
    customer: b?.customer ?? undefined,
    ...limits,
  };
}
export async function restriction(
  uid: number,
  period: number,
  options: Options,
) {
  if (!stripe) return;
  const p = await plan(uid);
  if (period < p.min)
    return "Your plan requires at least " + p.min + " seconds between checks.";
  if (p.name === "Free" && options.regions.length > 1)
    return "Multiple regions require Pro.";
}
