// Dev-only: mounts the real StudioWorkspace against the in-memory fake API.
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import StudioWorkspace from "../src/screens/studio/StudioWorkspace.jsx";
import StudioHome from "../src/screens/studio/StudioHome.jsx";
import { seed } from "./fakeApi.js";

const id = seed();
// #home starts on the Studio home page (drawing list, new drawing, DWG import)
const start = window.location.hash === "#home" ? "/design-studio" : `/design-studio/w?d=${id}&a=${id}`;
createRoot(document.getElementById("root")).render(
  <MemoryRouter initialEntries={[start]}>
    <Routes>
      <Route path="/design-studio" element={<StudioHome lang="en" />} />
      <Route path="/design-studio/w" element={<StudioWorkspace />} />
      <Route path="*" element={<div style={{ color: "#fff", padding: 20 }} id="left">Left the workspace</div>} />
    </Routes>
  </MemoryRouter>,
);
