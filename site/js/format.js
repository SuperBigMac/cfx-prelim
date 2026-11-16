// Number formatting shared by the text and the charts.
const MINUS = "−";
const NBSP = " ";

export function signed(v, digits = 1) {
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return `${s}%`;
  return `${v < 0 ? MINUS : "+"}${s}%`;
}

export function unsigned(v, digits = 1) {
  return `${v < 0 ? MINUS : ""}${Math.abs(v).toFixed(digits)}%`;
}

export function ci(est) {
  return `(±${est.pm.toFixed(1)}%,${NBSP}95%${NBSP}CI)`;
}

// "+4.7% (±2.2%, 95% CI)"
export function pm(est) {
  return `${signed(est.value)}${NBSP}${ci(est)}`;
}

// "4.7% (±2.2%, 95% CI)" for sentences that already say "up" or "rose"
export function upm(est) {
  return `${unsigned(est.value)}${NBSP}${ci(est)}`;
}

export function interval(est) {
  return `${signed(est.ci_lo)} to ${signed(est.ci_hi)}`;
}

export function thousands(n) {
  return Math.round(n).toLocaleString("en-US");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function day(iso) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
