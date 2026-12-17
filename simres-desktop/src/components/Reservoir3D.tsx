import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { rgbAt } from "./colors";
import { addEnvironment, buildWellMarker, disposeTree, type BlockGeo } from "../scene3d";
import { collectTickers } from "../wellModels";

interface Props {
  values: number[];
  nx: number;
  ny: number;
  min: number;
  max: number;
  palette: string;
  /** Semua sumur (i, j mulai dari 1); tiap sumur digambar sebagai model 3D sesuai tipenya (pumpjack atau Christmas tree). */
  wells: { i: number; j: number; type: string; name: string }[];
  thicknessScale: number;
  autoRotate: boolean;
  showGrid: boolean;
  /** Sel terpilih (indeks i + nx·j, mulai dari 0). Bersama `onSelect`, sel bisa diklik di blok 3D. */
  selected?: number | null;
  /** Sel yang ikut ditandai (misalnya pasangan simetri sel terpilih). */
  marked?: number[];
  onSelect?: (k: number) => void;
}

/**
 * Blok reservoir 3D: balok dengan permukaan atas berwarna sesuai properti,
 * dinding samping bergradasi, grid sel, dan model 3D untuk tiap sumur (pumpjack, Christmas tree injeksi air dan gas). Nilai diinterpolasi
 * halus saat snapshot berubah, tanpa auto-loop atau partikel yang berdenyut.
 */
export default function Reservoir3D(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);

  const targetRef = useRef<number[]>(props.values);
  const minRef = useRef(props.min);
  const maxRef = useRef(props.max);
  const paletteRef = useRef(props.palette);
  const thickRef = useRef(props.thicknessScale);
  const autoRef = useRef(props.autoRotate);
  const gridRef = useRef(props.showGrid);
  const selRef = useRef<number | null>(props.selected ?? null);
  const onSelectRef = useRef(props.onSelect);
  const markedRef = useRef<number[]>(props.marked ?? []);

  useEffect(() => {
    targetRef.current = props.values;
    minRef.current = props.min;
    maxRef.current = props.max;
    paletteRef.current = props.palette;
    thickRef.current = props.thicknessScale;
    autoRef.current = props.autoRotate;
    gridRef.current = props.showGrid;
    selRef.current = props.selected ?? null;
    onSelectRef.current = props.onSelect;
    markedRef.current = props.marked ?? [];
  }, [
    props.values,
    props.min,
    props.max,
    props.palette,
    props.thicknessScale,
    props.autoRotate,
    props.showGrid,
    props.selected,
    props.marked,
    props.onSelect,
  ]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const nx = props.nx;
    const ny = props.ny;
    const count = nx * ny;
    const sizeX = 10;
    const sizeY = (10 * ny) / Math.max(1, nx);
    const thick = 2.4;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setErr("WebGL tidak tersedia di WebView ini.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setSize(el.clientWidth || 800, el.clientHeight || 360, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      (el.clientWidth || 800) / (el.clientHeight || 360),
      0.1,
      100,
    );
    // Kamera awal: seluruh balok muat dan berada di tengah untuk rasio kanvas berapa pun.
    // Jarak dari bola pembatas balok dan sudut pandang terkecil (vertikal atau horizontal).
    const blockH = thick * props.thicknessScale;
    const tgtY = blockH * 0.45;
    const R = Math.hypot(sizeX / 2, sizeY / 2, blockH / 2);
    const vFov = (camera.fov * Math.PI) / 180;
    // jarak agar seluruh balok muat untuk rasio kanvas `aspect`; dihitung ulang saat ukuran kanvas berubah
    const fitDistFor = (aspect: number) => {
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
      return Math.min(31, (R / Math.sin(Math.min(vFov, hFov) / 2)) * 0.98);
    };
    const fitDist = fitDistFor(camera.aspect);
    const az = (38 * Math.PI) / 180;
    const elev = (34 * Math.PI) / 180;
    camera.position.set(
      fitDist * Math.cos(elev) * Math.sin(az),
      tgtY + fitDist * Math.sin(elev),
      fitDist * Math.cos(elev) * Math.cos(az),
    );
    camera.lookAt(0, tgtY, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, tgtY, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotateSpeed = 0.55;
    controls.minDistance = 7;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2.03;
    controls.enablePan = false;
    // selama pengguna belum memutar atau zoom sendiri, kamera ikut menyesuaikan ukuran kanvas
    let userMoved = false;
    controls.addEventListener("start", () => { userMoved = true; });

    scene.add(new THREE.HemisphereLight(0xffffff, 0xcfd4dc, 1.0));
    const dropEnv = addEnvironment(scene, renderer, 0.8);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(8, 14, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(-8, 5, -8);
    scene.add(rim);

    // ------------------------------------------------------------ base plane
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(sizeX * 1.18, sizeY * 1.18),
      new THREE.MeshBasicMaterial({ color: 0xe9ecf1, transparent: true, opacity: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    scene.add(floor);

    const floorGrid = new THREE.GridHelper(sizeX * 1.1, Math.max(nx, 2), 0xaab1bc, 0xcfd4dc);
    (floorGrid.material as THREE.Material).transparent = true;
    (floorGrid.material as THREE.Material).opacity = 0.6;
    (floorGrid.material as THREE.Material).depthWrite = false;
    floorGrid.position.y = -0.01;
    scene.add(floorGrid);

    // ------------------------------------------------------------- block group
    const block = new THREE.Group();
    scene.add(block);

    // top face: satu quad per sel, bukan interpolasi antar pusat sel
    const topPos: number[] = [];
    const topIdx: number[] = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x0 = (i / nx - 0.5) * sizeX;
        const x1 = ((i + 1) / nx - 0.5) * sizeX;
        const z0 = (j / ny - 0.5) * sizeY;
        const z1 = ((j + 1) / ny - 0.5) * sizeY;
        const b = (i + nx * j) * 4;
        topPos.push(
          x0, thick, z0,
          x1, thick, z0,
          x1, thick, z1,
          x0, thick, z1,
        );
        topIdx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
    }
    const topGeom = new THREE.BufferGeometry();
    const topPosAttr = new THREE.BufferAttribute(new Float32Array(topPos), 3);
    const topColArr = new Float32Array(4 * count * 3);
    const topColAttr = new THREE.BufferAttribute(topColArr, 3);
    topColAttr.setUsage(THREE.DynamicDrawUsage);
    topGeom.setAttribute("position", topPosAttr);
    topGeom.setAttribute("color", topColAttr);
    topGeom.setIndex(topIdx);
    const topMesh = new THREE.Mesh(
      topGeom,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
    );
    block.add(topMesh);

    // side walls: satu quad vertikal per sel batas
    type SideCell = { start: number; k: number };
    const sideCells: SideCell[] = [];
    const sidePos: number[] = [];
    const sideIdx: number[] = [];

    const addSideCell = (x0: number, z0: number, x1: number, z1: number, k: number) => {
      const start = sidePos.length / 3;
      sidePos.push(
        x0, thick, z0,
        x1, thick, z1,
        x1, 0, z1,
        x0, 0, z0,
      );
      sideIdx.push(start, start + 1, start + 2, start, start + 2, start + 3);
      sideCells.push({ start, k });
    };

    for (let i = 0; i < nx; i++) {
      const x0 = (i / nx - 0.5) * sizeX;
      const x1 = ((i + 1) / nx - 0.5) * sizeX;
      addSideCell(x0, -sizeY / 2, x1, -sizeY / 2, i);
      addSideCell(x0, sizeY / 2, x1, sizeY / 2, i + nx * (ny - 1));
    }
    for (let j = 0; j < ny; j++) {
      const z0 = (j / ny - 0.5) * sizeY;
      const z1 = ((j + 1) / ny - 0.5) * sizeY;
      addSideCell(-sizeX / 2, z0, -sizeX / 2, z1, nx * j);
      addSideCell(sizeX / 2, z0, sizeX / 2, z1, nx - 1 + nx * j);
    }

    const sideGeom = new THREE.BufferGeometry();
    const sidePosAttr = new THREE.BufferAttribute(new Float32Array(sidePos), 3);
    const sideColArr = new Float32Array(sidePos.length);
    const sideColAttr = new THREE.BufferAttribute(sideColArr, 3);
    sideColAttr.setUsage(THREE.DynamicDrawUsage);
    sideGeom.setAttribute("position", sidePosAttr);
    sideGeom.setAttribute("color", sideColAttr);
    sideGeom.setIndex(sideIdx);
    const sideMesh = new THREE.Mesh(
      sideGeom,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
    );
    block.add(sideMesh);

    // outer edges
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sizeX, thick, sizeY)),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.7 }),
    );
    edges.position.y = thick / 2;
    block.add(edges);

    // grid di batas sel: nx+1 dan ny+1 garis
    const xs = Array.from({ length: nx + 1 }, (_, i) => (i / nx - 0.5) * sizeX);
    const zs = Array.from({ length: ny + 1 }, (_, j) => (j / ny - 0.5) * sizeY);
    const gridPts: number[] = [];
    for (const x of xs) {
      gridPts.push(x, thick + 0.006, -sizeY / 2, x, thick + 0.006, sizeY / 2);
    }
    for (const z of zs) {
      gridPts.push(-sizeX / 2, thick + 0.006, z, sizeX / 2, thick + 0.006, z);
    }
    const topGrid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3)),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.28 }),
    );
    block.add(topGrid);

    // garis vertikal di batas sel pada dinding
    const sideGridPts: number[] = [];
    for (const x of xs) {
      sideGridPts.push(x, 0, -sizeY / 2, x, thick, -sizeY / 2);
      sideGridPts.push(x, 0, sizeY / 2, x, thick, sizeY / 2);
    }
    for (const z of zs) {
      sideGridPts.push(-sizeX / 2, 0, z, -sizeX / 2, thick, z);
      sideGridPts.push(sizeX / 2, 0, z, sizeX / 2, thick, z);
    }
    const sideGrid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(sideGridPts, 3)),
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.18 }),
    );
    block.add(sideGrid);

    // sel terpilih dan pasangannya diwarnai langsung (merah lembut), bukan ditinggikan
    let shownSel = "";
    const placeSelection = () => {
      const sig = `${selRef.current}|${markedRef.current.join(",")}`;
      if (sig === shownSel) return;
      shownSel = sig;
      applyColors();
    };

    // klik sel: pointer yang nyaris tidak bergeser dihitung klik (bukan orbit); sinar diuji ke permukaan atas
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      const cb = onSelectRef.current;
      if (!cb || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }
      down = null;
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      block.updateMatrixWorld(true);
      const hit = ray.intersectObject(topMesh, false)[0];
      if (hit && hit.faceIndex != null) cb(Math.floor(hit.faceIndex / 2));
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);

    // sumur: sel berwarna + model 3D + nama. Kelompok ini di luar `block` agar tidak ikut memipih saat skala tebal diubah;
    // tingginya mengikuti permukaan atas blok pada tiap frame.
    const geo: BlockGeo = {
      nx,
      ny,
      sizeX,
      sizeZ: sizeY,
      thick,
      topY: thick,
      xs: Array.from({ length: nx + 1 }, (_, k) => (k / nx - 0.5) * sizeX),
      zs: Array.from({ length: ny + 1 }, (_, k) => (k / ny - 0.5) * sizeY),
    };
    const markers = new THREE.Group();
    for (const w of props.wells) markers.add(buildWellMarker(geo, w, { minScale: 0.62, label: true, labelScale: Math.max(0.9, 0.9 * Math.min(1.6, 5 / nx + 0.4)) }));
    scene.add(markers);
    const tickers = collectTickers(markers); // pumpjack mengangguk, injeksi menampilkan aliran

    // ---------------------------------------------------------------- colors
    const scratch = new THREE.Color();
    const cur = props.values.slice();
    let curMin = props.min;
    let curMax = props.max;
    let curThick = 1;

    const applyColors = () => {
      const lo = curMin;
      const hi = curMax;
      const span = Math.max(1e-12, hi - lo);
      const pal = paletteRef.current;
      const setCol = (arr: Float32Array, idx2: number, val: number, mul = 1) => {
        const t = Math.max(0, Math.min(1, (val - lo) / span));
        const [r, g, b] = rgbAt(t, pal);
        scratch.setRGB((r / 255) * mul, (g / 255) * mul, (b / 255) * mul, THREE.SRGBColorSpace);
        arr[idx2 * 3] = scratch.r;
        arr[idx2 * 3 + 1] = scratch.g;
        arr[idx2 * 3 + 2] = scratch.b;
      };

      // penanda: terpilih merah lembut, pasangan merah lebih muda; menimpa warna nilai
      const selK = selRef.current;
      const marks = new Set(markedRef.current);
      const flat = (arr: Float32Array, idx2: number, hex: number, mul: number) => {
        scratch.setHex(hex, THREE.SRGBColorSpace);
        arr[idx2 * 3] = scratch.r * mul;
        arr[idx2 * 3 + 1] = scratch.g * mul;
        arr[idx2 * 3 + 2] = scratch.b * mul;
      };
      const mark = (k: number): number | null => (k === selK ? 0xe8606a : marks.has(k) ? 0xf4aaaa : null);
      for (let k = 0; k < count; k++) {
        const m = mark(k);
        for (let v = 0; v < 4; v++) {
          if (m != null) flat(topColArr, 4 * k + v, m, 1);
          else setCol(topColArr, 4 * k + v, cur[k]);
        }
      }
      for (const sc of sideCells) {
        const val = cur[sc.k] ?? 0;
        const m = mark(sc.k);
        for (let v = 0; v < 4; v++) {
          if (m != null) flat(sideColArr, sc.start + v, m, v < 2 ? 1 : 0.72);
          else setCol(sideColArr, sc.start + v, val, v < 2 ? 1 : 0.72);
        }
      }
      topColAttr.needsUpdate = true;
      sideColAttr.needsUpdate = true;
    };
    applyColors();

    // ---------------------------------------------------------------- animate
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      controls.autoRotate = autoRef.current;
      controls.update();
      placeSelection();
      topGrid.visible = gridRef.current;
      sideGrid.visible = gridRef.current;

      const tgt = targetRef.current;
      if (tgt.length === count) {
        let delta = 0;
        for (let k = 0; k < count; k++) {
          const d = tgt[k] - cur[k];
          if (Math.abs(d) > delta) delta = Math.abs(d);
          cur[k] += d * 0.16;
        }
        const rangeDelta =
          Math.abs(minRef.current - curMin) + Math.abs(maxRef.current - curMax);
        curMin += (minRef.current - curMin) * 0.16;
        curMax += (maxRef.current - curMax) * 0.16;
        if (delta > 1e-7 || rangeDelta > 1e-9) applyColors();
      }

      curThick += (thickRef.current - curThick) * 0.12;
      block.scale.y = curThick;

      markers.position.y = thick * (curThick - 1);
      const tm = performance.now() / 1000;
      for (const f of tickers) f(tm);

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
        if (!userMoved) {
          const dir = camera.position.clone().sub(controls.target).normalize();
          camera.position.copy(controls.target).addScaledVector(dir, fitDistFor(camera.aspect));
        }
      }
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      dropEnv();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      ro.disconnect();
      controls.dispose();
      topGeom.dispose();
      (topMesh.material as THREE.Material).dispose();
      sideGeom.dispose();
      (sideMesh.material as THREE.Material).dispose();
      (edges.geometry as THREE.BufferGeometry).dispose();
      (edges.material as THREE.Material).dispose();
      (topGrid.geometry as THREE.BufferGeometry).dispose();
      (topGrid.material as THREE.Material).dispose();
      (sideGrid.geometry as THREE.BufferGeometry).dispose();
      (sideGrid.material as THREE.Material).dispose();
      disposeTree(markers);
      scene.remove(markers);
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="three-stage">
      <div className="three-canvas" ref={boxRef} />
      {err ? <div className="three-error">{err}</div> : null}
    </div>
  );
}
