import { Loading } from "../../components/Loading";
import { useState, useEffect, type ReactNode } from "react";
import Landing, { Logo } from "./Landing";
import { ShieldCheck, Activity, Mail, Radio } from "lucide-react";
import { Recovery } from "./Recovery";
export function Auth({ children }: { children: (email: string) => ReactNode }) {
  const [recover, reset] = useState(false),
    [changed] = useState(location.search.includes("changed=1"));
  const [session, set] = useState<{
    user: { email: string } | null;
    google: boolean;
  }>();
  const [register, toggle] = useState(location.pathname === "/register"),
    [challenge, pending] = useState(""),
    [email, mail] = useState(""),
    [password, pass] = useState(""),
    [code, otp] = useState(""),
    [busy, wait] = useState(false);
  const oauth = new URLSearchParams(location.search).get("auth");
  const [error, warn] = useState(
    oauth === "conflict"
      ? "This email already has a password account."
      : oauth
        ? "Google sign-in failed. Try again."
        : "",
  );
  useEffect(() => {
    if (oauth || changed) history.replaceState(null, "", "/login");
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.user && location.pathname !== "/")
          history.replaceState(null, "", "/");
        set(data);
      })
      .catch(() => warn("Cannot connect. Refresh to retry."));
  }, []);
  if (session?.user) return children(session.user.email);
  if (location.pathname === "/" && !changed && !oauth && !session?.user) {
    if (!session && !error) return <Loading label="Loading Pulse" />;
    return <Landing />;
  }
  async function submit(action: string) {
    wait(true);
    warn("");
    try {
      const r = await fetch("/api/auth/" + action, {
        method: "POST",
        headers: { "X-Uptime": "1", "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "verify" ? { challenge, code } : { email, password },
        ),
      });
      if (!r.ok) throw Error(await r.text());
      if (r.status === 202) {
        pending((await r.json()).challenge);
        otp("");
      } else location.replace("/");
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const title = challenge
    ? "Verify your email"
    : register
      ? "Create account"
      : "Sign in";
  return (
    <main className="authPage">
      <div className="authIntro">
        <Logo />
        <div>
          <h2>Keep a pulse on your services.</h2>
          <p>
            <Activity />
            Track performance over time
          </p>
          <p>
            <Mail />
            Get outage and recovery emails
          </p>
          <p>
            <Radio />
            Share a live status page
          </p>
        </div>
        <span>
          <ShieldCheck />
          Pulse monitoring
        </span>
      </div>
      <div className="auth">
        <Logo />
        {recover ? (
          <Recovery back={() => reset(false)} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(
                challenge ? "verify" : register ? "register" : "login",
              );
            }}
          >
            <div>
              <h1>{title}</h1>
              {!challenge && (
                <p>
                  {register
                    ? "Set up your monitoring workspace."
                    : "Welcome back to your workspace."}
                </p>
              )}
            </div>
            {changed && !register && (
              <span role="status">Password updated. Sign in again.</span>
            )}
            {challenge ? (
              <>
                <span>
                  Enter the six-digit code sent to {email}. It expires in 10
                  minutes.
                </span>
                <label>
                  Verification code
                  <input
                    key="otp"
                    autoFocus
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(e) => otp(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Email
                  <input
                    required
                    type="email"
                    placeholder="you@company.com"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => mail(e.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    placeholder={
                      register
                        ? "At least 12 characters"
                        : "Enter your password"
                    }
                    required
                    minLength={12}
                    maxLength={256}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    value={password}
                    onChange={(e) => pass(e.target.value)}
                  />
                </label>
              </>
            )}
            {error && <span role="alert">{error}</span>}
            <button disabled={!session || busy}>
              {busy
                ? "Please wait…"
                : challenge
                  ? "Verify and sign in"
                  : register
                    ? "Send verification code"
                    : "Sign in"}
            </button>
            {challenge ? (
              <button
                type="button"
                className="alt"
                disabled={busy}
                onClick={() => submit("register")}
              >
                Resend code (after 60s)
              </button>
            ) : (
              <button
                type="button"
                className="alt"
                disabled={!session?.google || busy}
                onClick={() => location.assign("/api/auth/google")}
              >
                Continue with Google
                {session && !session.google ? " · setup required" : ""}
              </button>
            )}
            <button
              disabled={busy}
              type="button"
              className="link"
              onClick={() => {
                if (!challenge) {
                  history.replaceState(
                    null,
                    "",
                    register ? "/login" : "/register",
                  );
                  toggle(!register);
                }
                pending("");
                warn("");
                otp("");
              }}
            >
              {challenge
                ? "Change email"
                : register
                  ? "Already registered? Sign in"
                  : "Create an account"}
            </button>
            {!register && !challenge && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  reset(true);
                  pass("");
                }}
              >
                Forgot password?
              </button>
            )}
          </form>
        )}
      </div>
    </main>
  );
}
