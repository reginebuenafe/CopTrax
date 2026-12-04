import React from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "../src/contexts/AuthContext";
import InspectionQueuePage from "../src/pages/lab/InspectionQueuePage";
import "./labMoisture.mock";
import "../src/index.css";

createRoot(document.getElementById("root")).render(<AuthProvider><InspectionQueuePage /></AuthProvider>);
