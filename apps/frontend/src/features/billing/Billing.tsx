import { Loading, Problem } from "../../components/Feedback";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../api/client";
export function Billing() {
  const { data: p, isError } = useQuery({
    queryKey: ["plan"],
    queryFn: () => api("billing"),
  });
  const [busy, set] = useState(false),
    [error, warn] = useState("");
  async function open(action: string) {
    set(true);
    try {
      const { url } = await api("billing/" + action, "POST");
      location.assign(url);
    } catch {
      warn(
        "Stripe could not start this session. Check the test configuration.",
      );
      set(false);
    }
  }
  if (!p)
    return isError ? <Problem title="Unable to load plan" /> : <Loading />;
  return (
    <>
      <h1>Billing</h1>
      <article>
        <h2>{p.name} plan</h2>
        <p>
          {p.usage} monitors
          {p.enabled
            ? " of " + p.max + " · Minimum interval " + p.min + " seconds"
            : ""}
        </p>
        {p.enabled ? (
          <>
            <p>Stripe test mode</p>
            <div className="line">
              {p.name === "Free" && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => open("checkout")}
                >
                  Try Pro
                </button>
              )}
              {p.portal && (
                <button disabled={busy} onClick={() => open("portal")}>
                  Manage subscription and invoices
                </button>
              )}
            </div>
          </>
        ) : (
          <p>Billing is disabled. No plan limits apply.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </article>
    </>
  );
}
