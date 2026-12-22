import { notify, Loading, Problem, useConfirm } from "../components/Feedback";
import { lazy, Suspense } from "react";
import { Button } from "../components/ui/button";
import { Menu, Sun, Moon, RefreshCw, Bell, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../api/client";
import type { Monitor, Summary } from "../api/types";
import { Sidebar, pages } from "../layout/Sidebar";

import { Dashboard } from "../features/dashboard/Dashboard";

import { MonitorList } from "../features/monitors/MonitorList";
import { label } from "../features/monitors/model";

const Account = lazy(() =>
  import("../features/account/Account").then((module) => ({
    default: module.Account,
  })),
);
const Billing = lazy(() =>
  import("../features/billing/Billing").then((module) => ({
    default: module.Billing,
  })),
);
const Incidents = lazy(() =>
  import("../features/incidents/Incidents").then((module) => ({
    default: module.Incidents,
  })),
);
const Notifications = lazy(() =>
  import("../features/notifications/Notifications").then((module) => ({
    default: module.Notifications,
  })),
);
const Editor = lazy(() =>
  import("../features/monitors/Editor").then((module) => ({
    default: module.Editor,
  })),
);
const Details = lazy(() =>
  import("../features/monitors/Details").then((module) => ({
    default: module.Details,
  })),
);
const Reports = lazy(() =>
  import("../features/reports/Reports").then((module) => ({
    default: module.Reports,
  })),
);
const Pages = lazy(() =>
  import("../features/status-pages/Pages").then((module) => ({
    default: module.Pages,
  })),
);
export function App({ email }: { email: string }) {
  const [dark, theme] = useState(
    document.documentElement.classList.contains("dark"),
  );
  const [open, toggle] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width:1100px)");
    const close = () => toggle(false);
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const [selected, select] = useState<number>();
  const [page, go] = useState(0),
    [editing, edit] = useState<Monitor | null | undefined>(),
    [search, find] = useState(""),
    [error, warn] = useState("");
  const { data, isError, refetch, isFetching } = useQuery({
    queryKey: ["workspace", email],
    queryFn: async () =>
      Promise.all([
        api("monitors") as Promise<Monitor[]>,
        api("summary") as Promise<Summary>,
      ]),
    refetchInterval: 10000,
  });
  const monitors = data?.[0] ?? [],
    summary = data?.[1];
  const ask = useConfirm();
  const [secret, reveal] = useState("");
  async function trigger(m: Monitor, token = false) {
    if (
      token &&
      !(await ask(
        "Replace token",
        "The previous heartbeat token will stop working immediately.",
      ))
    )
      return;
    try {
      warn("");
      const result = await api(
        "monitors/" + m.id + (token ? "/heartbeat-token" : "/check"),
        "POST",
      );
      if (token) reveal(result.token);
      else {
        notify("Check requested for " + label(m));

        setTimeout(() => refetch(), 3500);
      }
    } catch (e: any) {
      warn(e.message);
    }
  }
  async function act(m: Monitor, method: string) {
    if (
      method === "DELETE" &&
      !(await ask(
        "Delete monitor",
        label(m) + " and its check history will be permanently removed.",
      ))
    )
      return;
    warn("");
    try {
      await api("monitors/" + m.id, method);
      notify(
        method === "DELETE"
          ? "Monitor deleted"
          : m.paused
            ? "Monitor resumed"
            : "Monitor paused",
      );
      await refetch();
    } catch (e: any) {
      warn(e.message);
    }
  }
  return (
    <div
      className={open ? "shell opened" : "shell"}
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      {open && (
        <button
          aria-label="Dismiss navigation"
          className="shade"
          onClick={() => toggle(false)}
        />
      )}
      <Sidebar
        email={email}
        close={() => toggle(false)}
        page={selected ? undefined : page}
        go={(next) => {
          select(undefined);
          go(next);
          toggle(false);
        }}
      />
      <main inert={open}>
        <div className="line top">
          <div className="tools">
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => {
                toggle(true);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLButtonElement>("aside .mobile")
                    ?.focus(),
                );
              }}
            >
              <Menu />
            </button>
            <span className="crumb">
              Workspace <ChevronRight />
            </span>
            {pages[page][0]}
            {selected ? " / Analytics" : ""}
          </div>
          <div className="tools">
            <span className={isError ? "live offline" : "live"}>
              {isError ? "Offline" : data ? "Live" : "Loading"}
            </span>
            <button
              title="Refresh"
              disabled={isFetching}
              onClick={() => refetch()}
            >
              <RefreshCw />
            </button>
            <button
              title={dark ? "Light mode" : "Dark mode"}
              onClick={() => {
                theme(!dark);
                document.documentElement.classList.toggle("dark", !dark);
                localStorage.setItem("pulse-theme", dark ? "light" : "dark");
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              title="Open notifications"
              onClick={() => {
                select(undefined);
                go(3);
              }}
            >
              <Bell />
            </button>
          </div>
        </div>
        <Suspense fallback={<Loading />}>
          {selected ? (
            <Details id={selected} back={() => select(undefined)} />
          ) : page === 7 ? (
            <Billing />
          ) : page === 6 ? (
            <Reports />
          ) : page === 5 ? (
            data ? (
              <Pages monitors={monitors} />
            ) : isError ? (
              <Problem title="Unable to load monitors" retry={refetch} />
            ) : (
              <Loading />
            )
          ) : page === 4 ? (
            <Account />
          ) : (
            <>
              <div className="line">
                <h1>{pages[page][0]}</h1>
                <Button className="primary" onClick={() => edit(null)}>
                  <Plus />
                  New monitor
                </Button>
              </div>

              {secret && (
                <article>
                  <b>Save this token now. It is shown only once.</b>
                  <p>POST {location.origin}/api/heartbeat</p>
                  <code>X-Uptime: 1</code>
                  <br />
                  <code>Authorization: Bearer {secret}</code>
                  <button onClick={() => reveal("")}>Dismiss</button>
                </article>
              )}
              {(error || isError) && (
                <p role="alert">
                  {error || "Unable to refresh monitoring data."}
                  <button
                    onClick={() => {
                      warn("");
                      void refetch();
                    }}
                  >
                    Retry
                  </button>
                </p>
              )}
              {!data && !isError && <Loading />}

              {summary && page === 0 && (
                <Dashboard go={go} summary={summary} monitors={monitors} />
              )}
              {data && page < 2 && (
                <MonitorList
                  {...{ monitors, search, find, select, edit, trigger, act }}
                />
              )}
              {data && page === 2 && <Incidents monitors={monitors} />}
              {summary && page === 3 && (
                <Notifications
                  edit={edit}
                  {...{ summary, monitors, email, refetch, notify, warn }}
                />
              )}
              {editing !== undefined && (
                <Editor
                  monitor={editing ?? undefined}
                  close={() => edit(undefined)}
                  save={async (body) => {
                    await api(
                      editing ? "monitors/" + editing.id : "monitors",
                      editing ? "PUT" : "POST",
                      body,
                    );
                    notify(editing ? "Monitor updated" : "Monitor created");
                    if (!editing || page !== 3) go(1);
                    find("");
                    await refetch();
                  }}
                />
              )}
            </>
          )}
        </Suspense>
      </main>
    </div>
  );
}
