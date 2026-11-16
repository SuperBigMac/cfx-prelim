import { sessionChart } from "./session_chart.js";

export function render(el, data) {
  sessionChart(el, data, {
    key: "bright",
    label: "Brightness",
    domain: [-2, 2],
    marks: {
      "2025-11-17": "First session",
      "2026-09-25": "After summer",
    },
  });
}
