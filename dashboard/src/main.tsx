import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.js";
import "./styles.css";
import { readAmbientMotionPreference, syncAmbientMotionDom } from "./lib/ambient-motion.js";

syncAmbientMotionDom(readAmbientMotionPreference());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
