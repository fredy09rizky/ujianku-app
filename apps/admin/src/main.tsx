import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Import the `latin` subset only: the plain entry points pull in cyrillic,
// greek, vietnamese and latin-ext faces too, which tripled the font payload for
// a UI that is entirely Indonesian (audit #33). The characters actually used
// (— – … · ’ “ ”) all live in the latin subset.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./index.css";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Elemen root tidak ditemukan");
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
