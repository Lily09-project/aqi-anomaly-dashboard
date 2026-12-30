import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App from "./App";
import { createLoader } from "./lib/data";
import { prefetchRoute } from "./lib/prefetch";
import { takeOver } from "./lib/takeover";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/theme.css";
import "./styles/visual.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

// Request the opened route's data now instead of after React's first render (see lib/prefetch.ts).
const loader = createLoader(import.meta.env.BASE_URL);
const html = document.documentElement;
let started = false;
const start = () => {
  if (started) return;
  started = true;
  takeOver(root, () => flushSync(() => createRoot(root).render(
    <StrictMode>
      <App loader={loader} />
    </StrictMode>,
  )));
};
// The static overview is on screen meanwhile; a link followed on it opens at once.
window.addEventListener("hashchange", () => {
  delete html.dataset.boot;
  start();
}, { once: true });
void prefetchRoute(loader, window.location.hash).then(start);
