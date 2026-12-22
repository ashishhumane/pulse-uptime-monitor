import { useState } from "react";
import {
  type LucideIcon,
  Activity,
  ArrowRight,
  Globe2,
  Mail,
  Radio,
  ChevronDown,
  Layers3,
} from "lucide-react";
export function Logo() {
  return (
    <a className="wordmark" href="/">
      <span>
        <Activity />
      </span>
      Pulse
    </a>
  );
}
const samples = [
  ["Website", "www.example.com", 118, 100],
  ["Public API", "api.example.com", 184, 99.93],
  ["Checkout", "shop.example.com", 215, 99.86],
] as const;
function Preview() {
  const [selected, select] = useState(1);
  const [name, host, ms, uptime] = samples[selected];
  const path = Array.from(
    { length: 88 },
    (_, i) =>
      (i ? "L" : "M") +
      i * 8 +
      " " +
      (104 +
        13 * Math.sin(i / 3 + selected) +
        7 * Math.cos(1.5 * i) -
        58 * Math.exp(-((i - 22 - selected * 15) ** 2) / 7) -
        30 * Math.exp(-((i - 12) ** 2) / 8) +
        6 * Math.sin(i * 3.9)),
  ).join(" ");
  return (
    <div className="demo" id="preview">
      <div className="demoTop">
        <span>
          <Layers3 />
          Monitor overview
        </span>
        <span>Sample data · Last 24 hours</span>
      </div>
      <div className="demoBody">
        <div className="demoList">
          {samples.map(([n, url], i) => (
            <button
              key={n}
              aria-pressed={selected === i}
              onClick={() => select(i)}
            >
              <span className="dot" />
              <span>
                {n}
                <small>{url}</small>
              </span>
              <ArrowRight />
            </button>
          ))}
        </div>
        <div className="demoChart">
          <div className="line">
            <b>
              {name} <small>{host}</small>
            </b>
            <span className="pill Up">Operational</span>
          </div>
          <div className="demoStats">
            <div>
              <small>Uptime</small>
              {uptime.toFixed(2)}%
            </div>
            <div>
              <small>Avg. response</small>
              {ms} ms
            </div>
          </div>
          <svg
            aria-label="Sample response times"
            viewBox="0 0 696 150"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="wash" x2="0" y2="1">
                <stop stopColor="var(--plot)" stopOpacity=".32" />
                <stop offset="100%" stopColor="var(--plot)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[30, 70, 110, 149].map((y) => (
              <path
                key={y}
                d={"M0 " + y + " H696"}
                stroke="var(--edge)"
                strokeDasharray="5 5"
              />
            ))}
            <path d={path + " L696 150 H0 Z"} fill="url(#wash)" />
            <path
              d={path}
              fill="none"
              stroke="var(--plot)"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="line">
            <small>24 hours ago</small>
            <small>Now</small>
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Landing() {
  return (
    <div className="landing">
      <header>
        <Logo />
        <nav>
          <a href="#preview">Dashboard</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div>
          <a href="/login">Sign in</a>
          <a className="cta" href="/register">
            Get started <ArrowRight />
          </a>
        </div>
      </header>
      <main>
        <div className="hero">
          <span className="eyebrow">
            <span className="dot" /> Website & API monitoring
          </span>
          <h1>
            Know when your site
            <br />
            <em>goes down.</em>
          </h1>
          <p>
            Track uptime and response times, get email alerts when something
            breaks, and share updates on a public status page.
          </p>
          <div className="heroActions">
            <a className="cta" href="/register">
              Start monitoring <ArrowRight />
            </a>
            <a href="#preview">
              Explore dashboard <ChevronDown />
            </a>
          </div>
        </div>
        <Preview />
        <div id="features">
          <h2>From the first check to recovery</h2>
          <div className="featureRow">
            {(
              [
                [
                  Globe2,
                  "Monitor services",
                  "Check websites, APIs, DNS records and TCP ports. Use heartbeats for scheduled jobs.",
                ],
                [
                  Mail,
                  "Get email alerts",
                  "Hear about outages, slow responses and expiring certificates. Get a follow-up when service returns.",
                ],
                [
                  Radio,
                  "Share status",
                  "Publish a status page with the components you choose and let subscribers follow incidents by email.",
                ],
              ] as [LucideIcon, string, string][]
            ).map(([Icon, title, body]) => (
              <div key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
        <div id="faq">
          <h2>Frequently asked questions</h2>
          {[
            [
              "How do I get started?",
              "Sign up with Google or verify your email with a six-digit code. Add your website or API URL, choose a check interval and enable email alerts.",
            ],
            [
              "When does Pulse report an outage?",
              "Pulse marks a monitor down after two consecutive failed checks. You can configure retries and schedule maintenance windows.",
            ],
            [
              "Can I keep my monitors private?",
              "Yes. Your dashboard requires sign-in. Only components you choose to publish appear on your public status page.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <footer>
          <Logo />
          <a href="/register">
            Create an account <ArrowRight />
          </a>
        </footer>
      </main>
    </div>
  );
}
