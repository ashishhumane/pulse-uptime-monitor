import { sessionCookie } from "../../middleware/security.ts";
import { origin } from "../../config/environment.ts";
import { limitStore } from "../../middleware/throttle.ts";
import { normalizeEmail, emailLimit } from "./limits.ts";
import { createSession } from "./session.service.ts";
import { background } from "../../runtime/lifecycle.ts";
import { Router, type Response } from "express";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { issue, verify } from "./otp.service.ts";
import {
  random,
  digest,
  derive,
  resetProof,
  validPassword,
  resetMail,
  replacePassword,
} from "./password.service.ts";
import { timingSafeEqual } from "node:crypto";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { prisma } from "../../database/prisma.ts";

const cookie = sessionCookie(process.env.NODE_ENV === "production");
const ttl = 7 * 86400000;
async function login(res: Response, id: number, expectedHash?: string) {
  const token = random();
  await prisma.session.deleteMany({ where: { expires: { lte: Date.now() } } });
  const created = await prisma.$transaction((tx) =>
    createSession(
      tx,
      {
        token: digest(token),
        uid: id,
        expires: Date.now() + ttl,
        device: (res.req.get("user-agent") || "").slice(0, 200),
      },
      res.locals.token,
      expectedHash,
    ),
  );
  if (!created) return false;
  res.cookie("pulse", token, { ...cookie, maxAge: ttl });
  return true;
}
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
const google =
  GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
    ? new OAuth2Client(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        origin + "/api/auth/google/callback",
      )
    : null;
export const auth = Router();
auth.use(cookieParser(), async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.locals.token = digest(String(req.cookies.pulse || ""));
  if (
    typeof req.cookies.pulse === "string" &&
    /^[a-f0-9]{64}$/.test(req.cookies.pulse)
  ) {
    const session = await prisma.session.findUnique({
      where: { token: res.locals.token, expires: { gt: Date.now() } },
      select: {
        users: {
          select: {
            id: true,
            email: true,
            display_name: true,
            password_hash: true,
          },
        },
      },
    });
    if (session) {
      const { password_hash, ...user } = session.users;
      res.locals.user = { ...user, manual: Number(password_hash !== null) };
    }
  }
  if (req.cookies.pulse && !res.locals.user) res.clearCookie("pulse", cookie);
  next();
});
auth.get("/auth/me", (_, res) =>
  res.json({ user: res.locals.user ?? null, google: !!google }),
);
auth.post("/auth/logout", async (_, res) => {
  await prisma.session.deleteMany({ where: { token: res.locals.token } });
  res.clearCookie("pulse", cookie).sendStatus(204);
});
auth.use(
  "/auth",
  rateLimit({
    store: limitStore("auth"),
    windowMs: 60000,
    limit: 20,
    message: "Please wait a minute before trying again.",
  }),
);
const minute = 60000;
auth.post(
  "/auth/register",
  emailLimit(5, 60 * minute, false, limitStore("register")),
);
auth.post(
  "/auth/forgot",
  emailLimit(5, 60 * minute, false, limitStore("forgot")),
);
auth.post(
  "/auth/login",
  emailLimit(10, 15 * minute, true, limitStore("login")),
);
auth.post(
  "/auth/reset",
  emailLimit(10, 15 * minute, true, limitStore("reset")),
);
auth.post("/auth/forgot", (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM)
    return res.status(503).send("Email delivery is unavailable.");
  if (email) background("password reset", resetMail(email));
  res.sendStatus(202);
});
auth.post("/auth/reset", async (req, res) => {
  const { password, code } = req.body ?? {},
    email = normalizeEmail(req.body?.email);
  if (!email) return res.status(400).send("Invalid or expired code.");
  if (!validPassword(password))
    return res.status(400).send("Use 12–256 characters.");
  const u = await prisma.user.findUnique({
    where: { email },
    select: { id: true, password_hash: true },
  });
  if (u?.password_hash && typeof code === "string" && /^\d{6}$/.test(code)) {
    const proof = resetProof(u.id, code);
    const a = await prisma.resetCode.updateMany({
      where: { uid: u.id, expires: { gt: Date.now() }, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    });
    if (
      a.count &&
      (await prisma.resetCode.findFirst({ where: { uid: u.id, proof } })) &&
      (await replacePassword(u.id, password, u.password_hash, proof))
    )
      return res.clearCookie("pulse", cookie).sendStatus(204);
  }
  res
    .status(400)
    .send("Invalid or expired code. Request another after five attempts.");
});
auth.post("/auth/verify", async (req, res) => {
  const { challenge, code } = req.body || {};
  if (
    typeof challenge !== "string" ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return res.status(400).send("Enter six digits.");
  try {
    const id = await verify(challenge, code);
    if (!id)
      return res
        .status(400)
        .send(
          "Invalid or expired code. Request a new code after five attempts.",
        );
    if (!(await login(res, id))) return res.sendStatus(401);
    res.sendStatus(204);
  } catch (e: any) {
    if (e.code === "P2002")
      return res.status(409).send("Already registered. Sign in.");
    throw e;
  }
});
auth.post(["/auth/register", "/auth/login"], async (req, res) => {
  const email = normalizeEmail(req.body?.email),
    password = req.body?.password;
  if (!email || !validPassword(password))
    return res
      .status(400)
      .send("Enter a valid email and a password of 12–256 characters.");
  if (/^\/auth\/register\/?$/i.test(req.path)) {
    const salt = random(),
      hash = salt + ":" + (await derive(password, salt)).toString("hex");
    if (
      await prisma.user.findUnique({ where: { email }, select: { id: true } })
    )
      return res
        .status(409)
        .send("Already registered. Use the original sign-in method.");
    try {
      const challenge = await issue(email, hash);
      if (!challenge)
        return res
          .status(429)
          .send("Wait 60 seconds before requesting another code.");
      return res.status(202).json({ challenge });
    } catch {
      return res
        .status(503)
        .send("Could not send the verification email. Try again.");
    }
  } else {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, password_hash: true },
    });
    const [salt, hash] = (
      user?.password_hash || random() + ":" + random() + random()
    ).split(":");
    if (
      !timingSafeEqual(
        await derive(password, salt),
        Buffer.from(hash, "hex"),
      ) ||
      !user?.password_hash
    )
      return res.status(401).send("Incorrect email or password.");
    if (!(await login(res, user.id, user.password_hash)))
      return res.status(401).send("Incorrect email or password.");
  }
  res.sendStatus(204);
});
auth.get("/auth/google", async (_, res) => {
  if (!google) return res.sendStatus(503);
  const { codeVerifier, codeChallenge } =
    await google.generateCodeVerifierAsync();
  const state = random();
  res.cookie("pulse_oauth", state + "." + codeVerifier, {
    ...cookie,
    maxAge: 600000,
  });
  res.redirect(
    google.generateAuthUrl({
      scope: ["openid", "email"],
      state,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    }),
  );
});
auth.get("/auth/google/callback", async (req, res) => {
  const [state, codeVerifier] = String(req.cookies.pulse_oauth || "").split(
    ".",
  );
  res.clearCookie("pulse_oauth", cookie);
  if (
    !google ||
    !state ||
    !codeVerifier ||
    state !== req.query.state ||
    typeof req.query.code !== "string"
  )
    return res.redirect("/?auth=failed");
  try {
    const { tokens } = await google.getToken({
      code: req.query.code,
      codeVerifier,
    });
    const profile = (
      await google.verifyIdToken({
        idToken: tokens.id_token!,
        audience: GOOGLE_CLIENT_ID,
      })
    ).getPayload();
    if (!profile?.email_verified || !profile.email || !profile.sub)
      throw Error();
    const existing = await prisma.user.findUnique({
      where: { google_id: profile.sub },
      select: { id: true },
    });
    const { id } =
      existing ??
      (await prisma.user.create({
        data: { google_id: profile.sub, email: profile.email.toLowerCase() },
        select: { id: true },
      }));
    if (!(await login(res, id))) return res.redirect("/?auth=failed");
    res.redirect("/");
  } catch (e: any) {
    res.redirect(e.code === "P2002" ? "/?auth=conflict" : "/?auth=failed");
  }
});
auth.use((_, res, next) => {
  if (!res.locals.user) return res.sendStatus(401);
  next();
});

auth.patch("/account", async (req, res) => {
  const name = req.body?.name;
  if (typeof name !== "string" || name.trim().length > 64)
    return res.sendStatus(400);
  await prisma.user.update({
    where: { id: res.locals.user.id },
    data: { display_name: name.trim() },
  });
  res.sendStatus(204);
});
auth.post("/auth/password", async (req, res) => {
  const { current, password } = req.body ?? {};
  if (
    !validPassword(current) ||
    !validPassword(password) ||
    current === password
  )
    return res
      .status(400)
      .send("Use a different password of 12–256 characters.");
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: res.locals.user.id },
  });
  if (!u.password_hash)
    return res.status(400).send("Use Google to manage your password.");
  const [salt, hash] = u.password_hash?.split(":") ?? [];
  if (
    !hash ||
    !timingSafeEqual(await derive(current, salt), Buffer.from(hash, "hex")) ||
    !(await replacePassword(u.id, password, u.password_hash))
  )
    return res.status(400).send("Check your current password.");
  res.clearCookie("pulse", cookie).sendStatus(204);
});
auth.get("/account/sessions", async (_, res) => {
  const sessions = await prisma.session.findMany({
    where: { uid: res.locals.user.id, expires: { gt: Date.now() } },
    orderBy: { expires: "desc" },
  });
  res.json(
    sessions.map(({ token, device, expires }) => ({
      key: digest(token),
      device,
      expires,
      current: token === res.locals.token,
    })),
  );
});
auth.delete("/account/sessions/:key", async (req, res) => {
  const uid = res.locals.user.id;
  const sessions = await prisma.session.findMany({
    where: { uid, token: { not: res.locals.token } },
    select: { token: true },
  });
  const revoked = sessions.find((s) => digest(s.token) === req.params.key);
  if (revoked)
    await prisma.session.deleteMany({ where: { uid, token: revoked.token } });
  res.sendStatus(204);
});
