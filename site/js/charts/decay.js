import { sessionChart } from "./session_chart.js";

export function render(el, data) {
  sessionChart(el, data, { key: "decay", label: "Ring time", domain: [-4, 4] });
}
