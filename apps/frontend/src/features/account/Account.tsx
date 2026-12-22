import {
  Loading,
  Problem,
  useConfirm,
  notify,
  failure,
} from "../../components/Feedback";
import { Fingerprint, MonitorSmartphone, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
type Session = {
  key: string;
  device: string;
  expires: number;
  current: boolean;
};
export function Account() {
  const ask = useConfirm(),
    [busy, lock] = useState(false);
  const { data, refetch, isError } = useQuery({
    queryKey: ["account"],
    queryFn: async () => ({
      user: (await api("auth/me")).user,
      sessions: (await api("account/sessions")) as Session[],
    }),
  });
  if (!data)
    return isError ? (
      <Problem title="Unable to load account" retry={refetch} />
    ) : (
      <Loading />
    );
  async function run(action: () => Promise<void>, refresh = true) {
    lock(true);

    try {
      await action();
      if (refresh) await refetch();
    } catch (e: any) {
      failure(e.message);
    } finally {
      lock(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>, password = false) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => {
      await api(
        password ? "auth/password" : "account",
        password ? "POST" : "PATCH",
        body,
      );
      if (password) location.replace("/?changed=1");
      else notify("Profile saved.");
    }, !password);
  }
  return (
    <div className="account workspace">
      <h1>Account</h1>

      <div className="pair">
        <article>
          <h2>
            <UserRound />
            Profile
          </h2>
          <div className="identity">
            <span className="avatar">
              {data.user.email.slice(0, 2).toUpperCase()}
            </span>
            <div>
              {data.user.email}
              <small>
                {data.user.manual ? "Email and password" : "Google account"}
              </small>
            </div>
          </div>
          <form onSubmit={(e) => submit(e)}>
            <label>
              Display name
              <input
                name="name"
                maxLength={64}
                defaultValue={data.user.display_name}
              />
            </label>
            <button disabled={busy} className="primary">
              Save profile
            </button>
          </form>
        </article>
        <article>
          <h2>
            <Fingerprint />
            Change password
          </h2>
          {data.user.manual ? (
            <form onSubmit={(e) => submit(e, true)}>
              <label>
                Current password
                <input
                  type="password"
                  name="current"
                  required
                  autoComplete="current-password"
                />
              </label>
              <label>
                New password
                <input
                  type="password"
                  name="password"
                  minLength={12}
                  maxLength={256}
                  required
                  autoComplete="new-password"
                  placeholder="At least 12 characters"
                />
              </label>
              <small>
                Changing your password signs you out on all devices.
              </small>
              <button disabled={busy} className="primary">
                Change password
              </button>
            </form>
          ) : (
            <p>Manage your password in your Google account.</p>
          )}
        </article>
      </div>
      <article>
        <h2>
          <MonitorSmartphone />
          Active sessions <span className="count">{data.sessions.length}</span>
        </h2>
        {data.sessions.map((s) => (
          <div className="record line" key={s.key}>
            <div>
              <b>{s.current ? "This session" : "Other session"}</b> · Expires{" "}
              {new Date(s.expires).toLocaleString()}
              <small>{s.device || "Unknown browser"}</small>
            </div>
            {!s.current && (
              <button
                disabled={busy}
                onClick={async () =>
                  (await ask(
                    "Revoke session",
                    "This device will be signed out. Your current session will stay active.",
                  )) &&
                  run(async () => {
                    await api("account/sessions/" + s.key, "DELETE");
                    notify("Session revoked.");
                  })
                }
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </article>
    </div>
  );
}
