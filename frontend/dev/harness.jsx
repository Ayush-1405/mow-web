// Dev-only: mounts the real StudioWorkspace against the in-memory fake API.
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import StudioWorkspace from "../src/screens/studio/StudioWorkspace.jsx";
import { seed } from "./fakeApi.js";

const id = seed();
createRoot(document.getElementById("root")).render(
  <MemoryRouter initialEntries={[`/design-studio/w?d=${id}&a=${id}`]}>
    <Routes>
      <Route path="/design-studio/w" element={<StudioWorkspace />} />
      <Route path="*" element={<div style={{ color: "#fff", padding: 20 }} id="left">Left the workspace</div>} />
    </Routes>
  </MemoryRouter>,
);
