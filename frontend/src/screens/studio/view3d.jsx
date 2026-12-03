// Mood Design Studio — the 3D view (Phase 8; 3DORBIT): the drawing's walls, doors and windows, floors, ceilings, columns,
// beams, furniture, light fittings and electrical points (8a) as solids, in their materials' colours, worked out from the plan (core/model3d.js, Manifold), shown with three.js. Orbit with the left
// mouse button, pan with the right, zoom with the wheel. It follows the drawing: an edit made while it is open (or undone)
// rebuilds it. Loaded only when opened, so 2D work downloads none of it.
import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadKernel } from "../../studio/kernel3d.js";
import { build3d, COLOURS } from "../../studio/core/model3d.js";
import { Modal } from "./panels.jsx";

/** A solid as a three.js mesh (flat faces, so walls read as walls) with its outline edges. */
function meshOf(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
  g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: p.color ?? COLOURS[p.type] ?? 0xdddddd, ...(p.type === "light" ? { emissive: 0x6b5a2a } : {}), roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    ...(p.type === "ceiling" ? { transparent: true, opacity: 0.55 } : {}) });
  const mesh = new THREE.Mesh(flat, mat);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: 0x3a3a3a }));
  const grp = new THREE.Group();
  grp.add(mesh, edges);
  grp.userData = { id: p.id, type: p.type };
  g.dispose();
  return grp;
}
const dispose = (obj) => obj.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });

export default function View3D({ ctl, onClose }) {
  const hostRef = useRef(null);
  const st = useRef({});
  const [ceilings, setCeilings] = useState(false);
  const [symbols, setSymbols] = useState(true);
  const [info, setInfo] = useState("Loading the 3D kernel …");
  const [err, setErr] = useState(null);

  // the scene, camera, renderer and controls: made once
  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
    catch { setErr("This browser cannot show 3D here (WebGL is turned off or not available). The 2D drawing is not affected."); st.current.noGl = true; return undefined; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setClearColor(0xf2f2ef);
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("data-testid", "v3d-canvas");
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(0.6, -0.9, 1.4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 10, 1e7);
    camera.up.set(0, 0, 1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    const model = new THREE.Group();
    scene.add(model);
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    const size = () => { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%"; camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); draw(); };
    const ro = new ResizeObserver(size);
    ro.observe(host);
    Object.assign(st.current, { renderer, scene, camera, controls, model, draw, size, fitted: false });
    size();
    return () => { ro.disconnect(); controls.dispose(); dispose(model); renderer.dispose(); renderer.domElement.remove(); };
  }, []);

  // Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) undo and redo the drawing while the 3D view is open (the workspace's keys are off while a
  // dialog is open); the model then follows
  useEffect(() => {
    const k = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) { e.preventDefault(); ctl.undo(); }
      else if (key === "y" || (key === "z" && e.shiftKey)) { e.preventDefault(); ctl.redo(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [ctl]);

  /** Look at the whole model from the south-west, from about 47° above (a doll's-house view into the rooms). */
  const fit = () => {
    if (st.current.noGl) return;
    const { model, camera, controls, draw } = st.current;
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const d = r / Math.sin((camera.fov * Math.PI) / 360) * 1.1;
    camera.position.set(c.x - d * 0.45, c.y - d * 0.55, c.z + d * 0.75);
    camera.near = d / 1000; camera.far = d * 20; camera.updateProjectionMatrix();
    controls.target.copy(c); controls.update(); draw();
  };

  // the model: built now, and again whenever the drawing changes
  useEffect(() => {
    let cancelled = false, timer = null;
    const rebuild = async () => {
      if (st.current.noGl) return;
      try {
        const M = await loadKernel();
        if (cancelled) return;
        const { model, draw } = st.current;
        const r = build3d(ctl.drawing.doc, M, { ceilings, symbols });
        for (const o of [...model.children]) { model.remove(o); dispose(o); }
        for (const p of r.parts) model.add(meshOf(p));
        const s = r.stats;
        setInfo(r.parts.length ? `${s.walls} walls, ${s.openings} openings, ${s.floors} floors, ${s.ceilings} ceilings, ${s.columns} columns, ${s.beams} beams, ${s.furniture} furniture, ${s.lights} lights, ${s.points} points${s.solids ? `, ${s.solids} solids` : ""} · ${s.triangles.toLocaleString()} triangles · built in ${s.ms} ms`
          : "Nothing to show in 3D: draw walls, floors or ceilings (Architecture tab), or solids (3D Modeling tab).");
        window.__mds3d = { stats: s, parts: r.parts.map((p) => ({ id: p.id, type: p.type, volume: p.volume, bbox: p.bbox })) };
        if (!st.current.fitted && r.parts.length) { fit(); st.current.fitted = true; } else draw();
        setErr(null);
      } catch (e) { setErr(`The 3D view could not be built: ${e.message}`); }
    };
    rebuild();
    const off = ctl.drawing.onChange(() => { clearTimeout(timer); timer = setTimeout(rebuild, 120); });
    return () => { cancelled = true; clearTimeout(timer); off(); };
  }, [ctl, ceilings, symbols]);

  return (
    <Modal title="3D view" size="v3d" onClose={onClose}
      foot={<><label style={{ display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" data-testid="v3d-ceilings" checked={ceilings} onChange={(e) => setCeilings(e.target.checked)} /> Ceilings</label>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" data-testid="v3d-symbols" checked={symbols} onChange={(e) => setSymbols(e.target.checked)} /> Furniture and fittings</label>
        <button type="button" className="mds-btn" data-testid="v3d-fit" onClick={fit}>Zoom to fit</button>
        <button type="button" className="mds-btn" data-testid="v3d-export" title="Save what is shown as a glTF file (.glb) for rendering (Blender, D5 Render, Twinmotion, Enscape …)"
          onClick={() => ctl.exportGltf({ ceilings, symbols })}>Export glTF</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="mds-btn" data-testid="v3d-close" onClick={onClose}>Close</button></>}>
      <div className="mds-v3d" ref={hostRef} />
      <div className="mds-pnote" data-testid="v3d-info">{err || info}</div>
    </Modal>
  );
}
