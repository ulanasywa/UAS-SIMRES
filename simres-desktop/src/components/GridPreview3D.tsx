import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { addLights, buildBlock, buildWellMarker, disposeTree, wellCss } from "../scene3d";

export interface PreviewWell {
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
  wells: PreviewWell[];
}

/**
 * Pratinjau 3D grid reservoir untuk halaman Grid: balok dengan proporsi
 * Nx·Δx × Ny·Δy, garis batas sel, sel sumur, dan arah sumbu i / j.
 * Scene dibuat sekali; hanya isi balok yang dibangun ulang saat parameter
 * berubah, sehingga sudut kamera tidak ter-reset saat mengetik.
 */
export default function GridPreview3D(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;

  // ----------------------------------------------------- scene (sekali saja)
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
    renderer.setSize(el.clientWidth || 800, el.clientHeight || 360, false);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    addLights(scene);
    const camera = new THREE.PerspectiveCamera(
      38,
      (el.clientWidth || 800) / (el.clientHeight || 360),
      0.1,
      200,
    );
    camera.position.set(11, 10, 13);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.6, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotateSpeed = 0.7;
    controls.minDistance = 6;
    controls.maxDistance = 40;
    controls.maxPolarAngle = Math.PI / 2.03;
    controls.enablePan = false;

    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      controls.autoRotate = autoRef.current;
      controls.update();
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
      ro.disconnect();
      controls.dispose();
      if (groupRef.current) {
        scene.remove(groupRef.current);
        disposeTree(groupRef.current);
        groupRef.current = null;
      }
      sceneRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
  }, []);

  // ------------------------------------- isi balok (dibangun ulang bila perlu)
  const wellsKey = props.wells.map((w) => `${w.i},${w.j},${w.type}`).join("|");
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (groupRef.current) {
      scene.remove(groupRef.current);
      disposeTree(groupRef.current);
    }
    const group = new THREE.Group();
    groupRef.current = group;
    scene.add(group);

    const geo = buildBlock(group, props);
    const seen = new Set<string>();
    for (const w of props.wells) {
      const key = `${Math.min(Math.max(1, w.i), geo.nx)},${Math.min(Math.max(1, w.j), geo.ny)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      group.add(buildWellMarker(geo, w));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.nx, props.ny, props.dxFt, props.dyFt, props.hFt, wellsKey]);

  return (
    <div className="gridprev">
      <div className="three-stage gridprev-stage">
        <div className="three-canvas" ref={boxRef} />
        {err ? <div className="three-error">{err}</div> : null}
        <label className="toggle gridprev-rot">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          <span /> Putar otomatis
        </label>
        <div className="three-hint">drag untuk orbit · scroll untuk zoom · ketebalan tidak berskala</div>
      </div>
      <div className="gridprev-legend">
        {props.wells.map((w) => (
          <span key={`${w.name}-${w.i}-${w.j}`}>
            <i style={{ background: wellCss(w.type) }} />
            {w.name} · sel ({w.i}, {w.j})
          </span>
        ))}
      </div>
    </div>
  );
}
