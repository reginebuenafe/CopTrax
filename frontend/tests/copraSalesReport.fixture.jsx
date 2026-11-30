import React from "react";
import { createRoot } from "react-dom/client";
import BOReportsPage from "../src/pages/owner/BOReportsPage";
import "../src/index.css";

createRoot(document.getElementById("root")).render(
  <main className="mx-auto max-w-7xl px-4 pb-6"><BOReportsPage /></main>,
);
