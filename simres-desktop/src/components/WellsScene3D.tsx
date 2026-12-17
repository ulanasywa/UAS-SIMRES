import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  addEnvironment, addLights, buildBlock, buildMascot, buildWellMarker, catScale, cellCenter, cellMarker, disposeTree,
  type BlockGeo,
} from "../scene3d";
import { collectTickers } from "../wellModels";

export interface SceneWell {
  i: number; // 1-based
  j: number; // 1-based
  type: string;
  name: string;
}

interface Props {
  nx: number;
  ny: number;
  dxFt: number;
  dyFt: number;
  hFt: number;
  wells: SceneWell[];
  selected: number | null;
  /** Mode tambah: klik sel kosong untuk menaruh sumur baru. */
  adding: boolean;
  addType: string;
  onSelect: (idx: number | null) => void;
  onMove: (idx: number, i: number, j: number) => void;
  onAdd: (i: number, j: number) => void;
}

const FREE = 0x1f9d6b;
const BUSY = 0xd23b3b;

/**
 * Adegan 3D untuk menata sumur: sumur produksi berupa pumpjack beranimasi, injeksi air dan injeksi gas berupa wellhead Christmas tree
 * (biru dan hijau), masing-masing di atas selnya. Klik sumur untuk memilih, seret untuk memindahkan ke sel lain (snap ke sel, sel terisi ditolak),
 * atau nyalakan mode tambah lalu klik sel kosong. Orbit kamera tetap aktif di luar sumur.
 */
export default function WellsScene3D(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const contentRef = useRef<THREE.Group | null>(null);
  const geoRef = useRef<BlockGeo | null>(null);
  const catsRef = useRef<THREE.Group[]>([]);
  const tickersRef = useRef<((t: number) => void)[]>([]);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;

  // --------------------------------------------- scene, kamera, dan interaksi (sekali)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setErr("WebGL tidak tersedia di WebView ini.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(el.clientWidth || 900, el.clientHeight || 460, false);
    const dom = renderer.domElement;
    dom.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
    el.appendChild(dom);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    addLights(scene);
    const dropEnv = addEnvironment(scene, renderer, 0.8);
    const camera = new THREE.PerspectiveCamera(38, (el.clientWidth || 900) / (el.clientHeight || 460), 0.1, 200);
    camera.position.set(10, 11, 13);

    const controls = new OrbitControls(camera, dom);
    controls.target.set(0, 0.8, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotateSpeed = 0.7;
    controls.minDistance = 5;
    controls.maxDistance = 40;
    controls.maxPolarAngle = Math.PI / 2.03;
    controls.enablePan = false;

    const overlay = new THREE.Group(); // sel hantu saat seret / hover mode tambah
    scene.add(overlay);
    let ghostKey = "";
    const clearOverlay = () => {
      ghostKey = "";
      for (const c of [...overlay.children]) {
        overlay.remove(c);
        disposeTree(c);
      }
    };

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pt = new THREE.Vector3();
    const setRay = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const cellAt = (e: PointerEvent): { i: number; j: number } | null => {
      const geo = geoRef.current;
      if (!geo) return null;
      setRay(e);
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -geo.topY), pt)) return null;
      const i = Math.floor(((pt.x + geo.sizeX / 2) / geo.sizeX) * geo.nx) + 1;
      const j = Math.floor(((pt.z + geo.sizeZ / 2) / geo.sizeZ) * geo.ny) + 1;
      if (i < 1 || j < 1 || i > geo.nx || j > geo.ny) return null;
      return { i, j };
    };
    const catAt = (e: PointerEvent): number | null => {
      setRay(e);
      const hit = ray.intersectObjects(catsRef.current, true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o) {
        if (typeof o.userData.idx === "number") return o.userData.idx;
        o = o.parent;
      }
      return null;
    };
    const occupied = (i: number, j: number, except = -1) =>
      propsRef.current.wells.some((w, k) => k !== except && w.i === i && w.j === j);

    interface Drag { idx: number; moved: boolean; from: { i: number; j: number }; cell: { i: number; j: number } }
    let drag: Drag | null = null;

    const showCell = (cell: { i: number; j: number }, free: boolean) => {
      const geo = geoRef.current;
      if (!geo) return;
      clearOverlay();
      overlay.add(cellMarker(geo, cell.i, cell.j, free ? FREE : BUSY, 0.5));
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const idx = catAt(e);
      if (idx !== null) {
        controls.enabled = false; // matikan orbit selama menyeret sumur
        dom.setPointerCapture(e.pointerId);
        const w = propsRef.current.wells[idx];
        drag = { idx, moved: false, from: { i: w.i, j: w.j }, cell: { i: w.i, j: w.j } };
        propsRef.current.onSelect(idx);
        dom.style.cursor = "grabbing";
        return;
      }
      if (propsRef.current.adding) {
        const c = cellAt(e);
        if (c && !occupied(c.i, c.j)) {
          clearOverlay();
          propsRef.current.onAdd(c.i, c.j);
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      const geo = geoRef.current;
      if (drag && geo) {
        const c = cellAt(e);
        if (c) {
          const free = !occupied(c.i, c.j, drag.idx);
          drag.moved = true;
          showCell(c, free);
          const cat = catsRef.current.find((g) => g.userData.idx === drag!.idx);
          if (cat) {
            const p = cellCenter(geo, c.i, c.j);
            cat.position.set(p.x, p.y + 0.35, p.z); // terangkat sedikit saat dibawa
          }
          if (free) drag.cell = c;
        }
        return;
      }
      if (e.buttons !== 0) return; // sedang orbit
      if (catAt(e) !== null) {
        dom.style.cursor = "grab";
        clearOverlay();
      } else if (propsRef.current.adding) {
        const c = cellAt(e);
        dom.style.cursor = "crosshair";
        if (c) {
          const geo2 = geoRef.current;
          if (geo2) {
            const free = !occupied(c.i, c.j);
            const key = `${c.i},${c.j},${propsRef.current.addType},${free}`;
            if (key === ghostKey) return; // sel dan jenis sama: pratinjau tidak perlu dibangun ulang
            clearOverlay();
            ghostKey = key;
            overlay.add(cellMarker(geo2, c.i, c.j, free ? FREE : BUSY, 0.45));
            // pratinjau sumur di sel yang akan ditempati
            if (free) {
              const ghost = buildMascot(propsRef.current.addType);
              ghost.traverse((o) => {
                const m = (o as THREE.Mesh).material as THREE.Material | undefined;
                if (m) { m.transparent = true; m.opacity = 0.55; }
              });
              ghost.scale.setScalar(catScale(geo2, propsRef.current.addType));
              ghost.position.copy(cellCenter(geo2, c.i, c.j));
              overlay.add(ghost);
            }
          }
        } else clearOverlay();
      } else {
        dom.style.cursor = "";
        clearOverlay();
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      controls.enabled = true;
      if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
      clearOverlay();
      dom.style.cursor = "";
      const geo = geoRef.current;
      if (d.moved && (d.cell.i !== d.from.i || d.cell.j !== d.from.j)) {
        propsRef.current.onMove(d.idx, d.cell.i, d.cell.j);
      } else if (geo) {
        const cat = catsRef.current.find((g) => g.userData.idx === d.idx);
        if (cat) {
          const p = cellCenter(geo, d.from.i, d.from.j);
          cat.position.set(p.x, p.y + 0.01, p.z); // kembali ke sel asal
        }
      }
    };
    const onLeave = () => {
      if (!drag) clearOverlay();
    };

    dom.addEventListener("pointerdown", onDown, true); // capture: lebih dulu dari OrbitControls
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointercancel", onUp);
    dom.addEventListener("pointerleave", onLeave);

    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      controls.autoRotate = autoRef.current;
      controls.update();
      const tm = performance.now() / 1000;
      for (const f of tickersRef.current) f(tm);
      renderer.render(scene, camera);
    };
    frame();

    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      dropEnv();
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown, true);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("pointerleave", onLeave);
      controls.dispose();
      clearOverlay();
      if (contentRef.current) {
        scene.remove(contentRef.current);
        disposeTree(contentRef.current);
        contentRef.current = null;
      }
      sceneRef.current = null;
      renderer.dispose();
      if (dom.parentElement === el) el.removeChild(dom);
    };
  }, []);

  // ------------------------------------------------- isi (dibangun ulang bila data berubah)
  const wellsKey = props.wells.map((w) => `${w.i},${w.j},${w.type},${w.name}`).join("|");
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (contentRef.current) {
      scene.remove(contentRef.current);
      disposeTree(contentRef.current);
    }
    const group = new THREE.Group();
    contentRef.current = group;
    scene.add(group);

    const geo = buildBlock(group, props);
    geoRef.current = geo;
    const cats: THREE.Group[] = [];
    props.wells.forEach((w, idx) => {
      const marker = buildWellMarker(geo, w, { label: true });
      marker.traverse((o) => {
        if (o.userData.isCat) {
          o.userData.idx = idx;
          cats.push(o as THREE.Group);
        }
      });
      group.add(marker);
      if (idx === props.selected) group.add(cellMarker(geo, w.i, w.j, 0x111111, 0.16)); // sel terpilih
    });
    catsRef.current = cats;
    tickersRef.current = collectTickers(group);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.nx, props.ny, props.dxFt, props.dyFt, props.hFt, wellsKey, props.selected]);

  return (
    <div className="gridprev wells-scene">
      <div className={`three-stage gridprev-stage${props.adding ? " adding" : ""}`}>
        <div className="three-canvas" ref={boxRef} />
        {err ? <div className="three-error">{err}</div> : null}
        <label className="toggle gridprev-rot">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          <span /> Putar otomatis
        </label>
        <div className="three-hint">
          {props.adding
            ? "klik sel kosong untuk menaruh sumur · Esc untuk batal"
            : "klik sumur untuk memilih · seret untuk memindahkan · drag latar untuk orbit"}
        </div>
      </div>
    </div>
  );
}
