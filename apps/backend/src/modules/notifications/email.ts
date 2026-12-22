function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
export function emailHtml(title: string, body: string, code?: string) {
  const heading = escape(title.replace(/^Pulse · /, ""));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading}</title></head>
<body style="margin:0;background:#f1f5f9;font:16px/1.6 Arial,sans-serif;color:#172033">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:white;border-radius:14px;border:1px solid #dbe3ee">
<tr><td style="padding:22px 28px;background:#10233e;color:#fff;border-radius:14px 14px 0 0;font-size:21px;font-weight:bold"><span style="color:#5eead4">●</span> Pulse</td></tr>
<tr><td style="padding:28px;overflow-wrap:anywhere"><h1 style="margin:0 0 18px;font-size:23px;line-height:1.3">${heading}</h1>
${code ? `<div style="margin:20px 0;padding:16px;background:#e6faf7;color:#115e59;font:bold 30px monospace;text-align:center;letter-spacing:5px">${escape(code)}</div>` : ""}
<div style="color:#475569">${escape(body).replaceAll("\n", "<br>")}</div></td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;color:#64748b;font-size:13px">Pulse &nbsp;·&nbsp; Uptime monitoring</td></tr></table></td></tr></table></body></html>`;
}
