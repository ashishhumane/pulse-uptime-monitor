import { Loading } from "./components/Loading";
import { Component, type ReactNode } from "react";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Auth } from "./features/auth/Auth";

import "@fontsource-variable/inter";
import "./styles/global.css";
import "./styles/pulse.css";
import "./styles/experience.css";
import "./styles/workspace.css";
if (
  (localStorage.getItem("pulse-theme") ??
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) ===
  "dark"
)
  document.documentElement.classList.add("dark");
const PublicPage = lazy(() =>
  import("./features/status-pages/PublicPage").then((module) => ({
    default: module.PublicPage,
  })),
);
const App = lazy(() =>
  import("./app/App").then((module) => ({ default: module.App })),
);
const Feedback = lazy(() =>
  import("./components/Feedback").then((m) => ({ default: m.Feedback })),
);
class ErrorPage extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="empty">
        <h1>Pulse could not load this page</h1>
        <button onClick={() => location.reload()}>Reload page</button>
        <a href="/">Return home</a>
      </main>
    ) : (
      this.props.children
    );
  }
}
const client = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <ErrorPage>
      <Suspense fallback={<Loading />}>
        {location.pathname.startsWith("/status/") ? (
          <Feedback>
            <PublicPage slug={location.pathname.split("/")[2]} />
          </Feedback>
        ) : ["/", "/login", "/register"].includes(location.pathname) ? (
          <Auth>
            {(email) => (
              <Feedback>
                <App email={email} />
              </Feedback>
            )}
          </Auth>
        ) : (
          <main className="empty">
            <h1>Page not found</h1>
            <a href="/">Return home</a>
          </main>
        )}
      </Suspense>
    </ErrorPage>
  </QueryClientProvider>,
);
