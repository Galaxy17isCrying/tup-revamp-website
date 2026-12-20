export const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const fmt = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
