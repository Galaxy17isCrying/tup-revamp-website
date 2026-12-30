let sent = false;

export function recordVisit() {
  if (sent) return;
  sent = true;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  let firstToday = false;
  try {
    firstToday = localStorage.getItem("cu-visit") !== today;
    localStorage.setItem("cu-visit", today);
  } catch { /* storage blocked: count the view only */ }
  const body = JSON.stringify({ path: location.pathname.replace(/\/+$/, "") || "/", college: new URLSearchParams(location.search).get("c"), firstToday });
  fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}
