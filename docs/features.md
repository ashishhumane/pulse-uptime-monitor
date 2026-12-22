# Using Pulse

[Back to Pulse](../README.md)

## Authentication

Registration and password recovery each allow five requests per normalized email per hour. Login and password reset each allow ten failed attempts per email every 15 minutes. A throttled request returns 429 with a Retry-After header. These counters use Redis across API instances. Each endpoint has its own email counter. The general auth, heartbeat and test email limits also use Redis. Protected routes return 503 if the store cannot verify an attempt.

Each account can have five sessions. Signing in rotates the browser token and removes excess sessions, keeping those with the latest expiry. Password changes and resets revoke all sessions. Manual sign-in rechecks the password hash under a MySQL row lock before creating a session.

Fill SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and SMTP_FROM in the root .env and restart npm run dev. Use port 587 for STARTTLS or 465 for implicit TLS. Use an authorized sender address. Quote values containing #. Registration requires a six-digit code within ten minutes. Five attempts are allowed per code. Resending after one minute invalidates the previous code.

For Google, configure a web OAuth client with redirect URI http://127.0.0.1:5173/api/auth/google/callback and set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Open the app at http://127.0.0.1:5173 using that same host. Verified Google identities skip OTP. There is no automatic account linking. Existing monitors without an owner remain unassigned.


## Dashboard and monitoring

Open New monitor to configure GET, HEAD or HTTPS POST, optional exact HTTP status, timeout, retries, a GET text check (first ~256 KiB of decoded text), group, tags, certificate warnings and one-time or recurring maintenance windows. Use public targets you control. Only non-sensitive Accept, Accept-Language and X-* headers are supported. Headers are stored in plain text. Create a separate monitor to change the URL and keep historical results distinct.

Dashboard statistics cover the last 24 hours. Uptime is successful checks divided by all checks, including isolated failures. Latency averages successful checks only. Charts group by clock hour with data. Each bar represents one of the last 48 completed checks. A scheduled check records only its final attempt. During maintenance no new checks start.

Enable email for each monitor to receive downtime, recovery and optional TLS expiry notifications at the verified account email. The worker records notifications in MySQL with the check and retries failed deliveries up to five total attempts. Notifications shows the latest 30. SMTP settings are shared with verification emails.


## Account and individual analytics

Use Forgot password on the sign-in screen for password accounts. A six-digit code expires after 10 minutes, allows five attempts and can be requested once per minute. Google accounts use Google recovery. Resetting or changing a password ends all sessions. Account lets you update your display name, change your password and revoke other sessions.

Click the monitor name on Dashboard or Monitors for 24-hour, 7-day or 30-day analytics. Chart buckets cover one hour, six hours or one day respectively. Downtime sums the part of each confirmed incident inside the selected window, including open incidents through now. This may include paused time if the incident remains open. Gaps without checks are excluded from sample-based uptime. History pages show 20 checks each.

With the local API running, `npm run test:analytics -w backend` inserts a temporary paused monitor, verifies time ranges and removes the test records. The Mailpit browser test also covers profile changes, revocation and recovery.

## Incident log, delivery and public pages

Apply `npm run db:deploy -w backend` before starting the updated API and workers. The email failure migration adds a nullable category to owner alerts. Raw SMTP responses are excluded.

Notifications filters the latest 30 owner alerts by delivery status. Sent means the SMTP server accepted the message. After five failed attempts, Retry email starts a new cycle. If a worker stops mid-send, the final attempt stays reserved for two minutes. Account codes, monitor alerts, subscriber updates and reports include HTML and plain text.

Incidents supports manual reports, severity, acknowledgement, free-text assignment, cause, notes, resolution and JSON export. No team membership or permissions have been added. Automatic incidents close on recovery. Only automatic events count towards measured downtime, mean recovery time and the mean healthy interval between outages.

npm run dev starts a dedicated BullMQ notification process. For standalone delivery use npm run notifications -w backend. Email is the only active delivery channel. Other adapters are disabled even if their credentials are present. Use the monitor editor to enable email alerts.
Optional reminders fire once for unresolved downtime. Slow alert cooldowns apply only to degradation. Delivery is at least once. A failed delivery can be retried from Notifications after five attempts.

Status pages start private. Assign explicit public labels to selected monitors. A published page appears at `/status/<slug>`. Health results cache for 15 seconds. The API checks publication on each request. Private monitor configuration and internal notes are excluded. A verified Pulse account is required to subscribe or unsubscribe. The local dev server is not internet-facing.

## Reports and optional billing

Reports compares check-based uptime and nearest-rank successful latency percentiles. UTC hourly or daily summaries are calculated from raw checks. Use print to save a PDF. Weekly emails cover seven days. Monthly emails cover 30 days and run on the first at 08:00 UTC. Sending is off by default.

Billing requires a Stripe test secret, recurring test price ID and endpoint signing secret. Configure the Stripe customer portal for invoices and subscription management. Forward customer.subscription.created, updated and deleted events to /api/stripe/webhook using the Stripe CLI in local testing. Never enable live charges here. Test billing reads STRIPE_SECRET_KEY, STRIPE_PRICE_ID and STRIPE_WEBHOOK_SECRET when explicitly supplied. While disabled, there are no plan restrictions. With test billing on, limits apply to new monitors and interval or region edits. Existing monitors continue after a downgrade. There is no live payment configuration.
