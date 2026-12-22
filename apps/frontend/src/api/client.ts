export async function api(path: string, method = "GET", data?: object) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "X-Uptime": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (r.status === 401) location.replace("/");
  if (!r.ok) throw Error((await r.text()) || "Request failed");
  if (r.status === 200) return r.json();
}
