import {
  Activity,
  LayoutDashboard,
  Globe2,
  TriangleAlert,
  Bell,
  UserRound,
  Radio,
  FileChartColumn,
  CreditCard,
  LogOut,
  X,
} from "lucide-react";
import { api } from "../api/client";
export const pages = [
  ["Dashboard", LayoutDashboard],
  ["Monitors", Globe2],
  ["Incidents", TriangleAlert],
  ["Notifications", Bell],
  ["Account", UserRound],
  ["Status pages", Radio],
  ["Reports", FileChartColumn],
  ["Billing", CreditCard],
] as const;
export function Sidebar({
  page,
  go,
  email,
  close,
}: {
  page?: number;
  go: (next: number) => void;
  email: string;
  close: () => void;
}) {
  function item(i: number) {
    const [title, Icon] = pages[i];
    return (
      <button
        key={i}
        aria-current={page === i ? "page" : undefined}
        className={page === i ? "active" : ""}
        onClick={() => go(i)}
      >
        <Icon />
        {title}
      </button>
    );
  }
  return (
    <aside>
      <div className="brand">
        <span>
          <Activity />
        </span>
        Pulse
        <button aria-label="Close menu" className="mobile" onClick={close}>
          <X />
        </button>
      </div>
      <h3>Monitoring</h3>
      {[0, 1, 2, 5, 6].map(item)}
      <h3>Workspace</h3>
      {[3, 4, 7].map(item)}
      <div className="profile">
        <button onClick={() => go(4)} title={email}>
          <span className="avatar">{email.slice(0, 2).toUpperCase()}</span>
          <span>
            My account<small>{email}</small>
          </span>
        </button>
        <button
          title="Sign out"
          aria-label="Sign out"
          onClick={async () => {
            await api("auth/logout", "POST");
            location.replace("/login");
          }}
        >
          <LogOut />
        </button>
      </div>
    </aside>
  );
}
