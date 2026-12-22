import { useState } from "react";
import { api } from "../../api/client";
export function Recovery({ back }: { back: () => void }) {
  const [email, mail] = useState(""),
    [sent, set] = useState(false),
    [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [cooldown, delay] = useState(0);
  async function send(password?: object) {
    lock(true);
    warn("");
    try {
      if (!password && Date.now() < cooldown)
        throw Error("Please wait a minute before requesting another code.");
      await api("auth/" + (password ? "reset" : "forgot"), "POST", {
        ...password,
        email,
      });
      if (password) location.replace("/?changed=1");
      else {
        set(true);
        delay(Date.now() + 60000);
      }
    } catch (e: any) {
      warn(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send(
          sent ? Object.fromEntries(new FormData(e.currentTarget)) : undefined,
        );
      }}
    >
      <h1>Reset password</h1>
      {sent ? (
        <>
          <span>
            If {email} has a password account, a code will arrive shortly. It
            expires in 10 minutes.
          </span>
          <label>
            Verification code
            <input
              name="code"
              required
              pattern="[0-9]{6}"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </label>
          <label>
            New password
            <input
              required
              name="password"
              type="password"
              placeholder="At least 12 characters"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
            />
          </label>
        </>
      ) : (
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => mail(e.target.value)}
          />
        </label>
      )}
      {error && <span role="alert">{error}</span>}
      <button disabled={busy}>
        {sent ? "Reset password" : "Send reset code"}
      </button>
      {sent && (
        <button
          type="button"
          disabled={busy}
          className="alt"
          onClick={() => send()}
        >
          Resend code after 60s
        </button>
      )}
      <button type="button" className="link" onClick={back}>
        Back to sign in
      </button>
    </form>
  );
}
