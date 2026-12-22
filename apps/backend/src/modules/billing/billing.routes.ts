import { Router, type RequestHandler } from "express";
import type Stripe from "stripe";
import { prisma } from "../../database/prisma.ts";
import { stripe, price, secret, plan } from "./plans.service.ts";
import { origin } from "../../config/environment.ts";
export const billing = Router();
billing.get("/", async (_, res) => {
  const { customer, ...p } = await plan(res.locals.user.id);
  const usage = await prisma.monitor.count({
    where: { ownerId: res.locals.user.id },
  });
  res.json({ ...p, usage, portal: !!customer });
});
billing.post("/checkout", async (_, res) => {
  if (!stripe) return res.sendStatus(503);
  const { id, email } = res.locals.user;
  const p = await plan(id);
  if (p.name === "Pro") return res.sendStatus(409);
  const customer =
    p.customer ??
    (
      await stripe.customers.create(
        { email },
        { idempotencyKey: "pulse-" + id },
      )
    ).id;
  await prisma.billing.createMany({
    data: [{ uid: id, customer }],
    skipDuplicates: true,
  });
  const sess = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      customer,
      line_items: [{ price, quantity: 1 }],
      success_url: origin + "/",
      cancel_url: origin + "/",
    },
    {
      idempotencyKey: "checkout-" + id + "-" + Math.floor(Date.now() / 600000),
    },
  );
  res.json({ url: sess.url });
});
billing.post("/portal", async (_, res) => {
  const p = await plan(res.locals.user.id);
  if (!stripe || !p.customer) return res.sendStatus(409);
  const session = await stripe.billingPortal.sessions.create({
    customer: p.customer,
    return_url: origin + "/",
  });
  res.json({ url: session.url });
});
export const webhook: RequestHandler = async (req, res) => {
  if (!stripe || !secret) return res.sendStatus(503);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.get("stripe-signature") || "",
      secret,
    );
  } catch {
    return res.sendStatus(400);
  }
  if (event.livemode) return res.sendStatus(400);
  if (event.type.startsWith("customer.subscription.")) {
    const sub = event.data.object as Stripe.Subscription;
    const customer =
      typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const now = Date.now();
    if (await prisma.billing.findUnique({ where: { customer } })) {
      const live = await stripe.subscriptions.list({
        customer,
        price,
        status: "all",
        limit: 100,
      });
      const active = live.data.some(
        (s) => s.status === "active" || s.status === "trialing",
      );
      await prisma.billing.updateMany({
        where: { customer, checked: { lte: now } },
        data: { active, checked: now },
      });
    }
  }
  res.sendStatus(200);
};
