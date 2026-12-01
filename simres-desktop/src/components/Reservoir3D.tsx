import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { rgbAt } from "./colors";

interface Props {
  values: number[];
  nx: number;
  ny: number;
  min: number;
  max: number;
  palette: string;
  wellIndex: number;
  wellType: string;
  well2Index?: number | null;
  well2Type?: string;
  thicknessScale: number;
  autoRotate: boolean;
  showGrid: boolean;
}

/**
 * Blok reservoir 3D: balok dengan permukaan atas berwarna sesuai properti,
 * dinding samping bergradasi, grid sel, dan sumur vertikal. Nilai diinterpolasi
 * halus saat snapshot berubah, tanpa auto-loop atau partikel yang berdenyut.
 */
export default function Reservoir3D(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);

  const targetRef = useRef<number[]>(props.values);
  const minRef = useRef(props.min);
  const maxRef = useRef(props.max);
  const paletteRef = useRef(props.palette);
  const wellRef = useRef(props.wellIndex);
  const thickRef = useRef(props.thicknessScale);
  const autoRef = useRef(props.autoRotate);
  const gridRef = useRef(props.showGrid);

  useEffect(() => {
    targetRef.current = props.values;
    minRef.current = props.min;
    maxRef.current = props.max;
    paletteRef.current = props.palette;
    wellRef.current = props.wellIndex;
    thickRef.current = props.thicknessScale;
    autoRef.current = props.autoRotate;
    gridRef.current = props.showGrid;
  }, [
    props.values,
    props.min,
    props.max,
    props.palette,
    props.wellIndex,
    props.thicknessScale,
    props.autoRotate,
    props.showGrid,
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
    const wellHex =
      props.wellType === "water_injector" ? 0x38bdf8
        : props.wellType === "gas_injector" ? 0x34d399
          : 0xf43f5e;
    const wellCap =
      props.wellType === "water_injector" ? 0xbae6fd
        : props.wellType === "gas_injector" ? 0xd9f99d
          : 0xfecdd3;
    const well2Hex =
      props.well2Type === "water_injector" ? 0x38bdf8
        : props.well2Type === "gas_injector" ? 0x34d399
          : 0xf43f5e;
    const well2Cap =
      props.well2Type === "water_injector" ? 0xbae6fd
        : props.well2Type === "gas_injector" ? 0xd9f99d
          : 0xfecdd3;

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
    camera.position.set(9.5, 10.2, 11.8);
    camera.lookAt(0, 2.0, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotateSpeed = 0.55;
    controls.minDistance = 7;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2.03;
    controls.enablePan = false;

    scene.add(new THREE.HemisphereLight(0x67e8f9, 0x020617, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(8, 14, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x22d3ee, 0.9);
    rim.position.set(-8, 5, -8);
    scene.add(rim);

    // ------------------------------------------------------------ base plane
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(sizeX * 1.18, sizeY * 1.18),
      new THREE.MeshBasicMaterial({ color: 0x07111f, transparent: true, opacity: 0.85 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    scene.add(floor);

    const floorGrid = new THREE.GridHelper(sizeX * 1.1, Math.max(nx, 2), 0x1e5566, 0x11303f);
    (floorGrid.material as THREE.Material).transparent = true;
    (floorGrid.material as THREE.Material).opacity = 0.25;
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
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.55 }),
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
      new THREE.LineBasicMaterial({ color: 0x07131f, transparent: true, opacity: 0.32 }),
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
      new THREE.LineBasicMaterial({ color: 0x07131f, transparent: true, opacity: 0.2 }),
    );
    block.add(sideGrid);

    // outline sel sumur: memperjelas bahwa sumur berada di tengah satu sel
    const wIdx = props.wellIndex;
    const wi = wIdx % nx;
    const wj = Math.floor(wIdx / nx);
    const wx0 = (wi / nx - 0.5) * sizeX;
    const wx1 = ((wi + 1) / nx - 0.5) * sizeX;
    const wz0 = (wj / ny - 0.5) * sizeY;
    const wz1 = ((wj + 1) / ny - 0.5) * sizeY;
    const cellPts = [
      new THREE.Vector3(wx0, thick + 0.012, wz0),
      new THREE.Vector3(wx1, thick + 0.012, wz0),
      new THREE.Vector3(wx1, thick + 0.012, wz1),
      new THREE.Vector3(wx0, thick + 0.012, wz1),
    ];
    const wellOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(cellPts),
      new THREE.LineBasicMaterial({ color: wellHex, transparent: true, opacity: 0.95 }),
    );
    block.add(wellOutline);

    // ------------------------------------------------------------------ well
    const wellGroup = new THREE.Group();
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.15, 16),
      new THREE.MeshStandardMaterial({
        color: wellHex,
        emissive: wellHex,
        emissiveIntensity: 0.9,
        roughness: 0.35,
      }),
    );
    pipe.position.y = thick + 0.575;
    wellGroup.add(pipe);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 16, 16),
      new THREE.MeshBasicMaterial({ color: wellCap }),
    );
    cap.position.y = thick + 1.15;
    wellGroup.add(cap);
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(0.09, 0.13, 40),
      new THREE.MeshBasicMaterial({ color: wellHex, side: THREE.DoubleSide }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = thick + 0.012;
    block.add(pad);
    block.add(wellGroup);

    // --------------------------------------------------------- sumur kedua
    let well2Group: THREE.Group | null = null;
    let well2Pipe: THREE.Mesh | null = null;
    let well2CapMesh: THREE.Mesh | null = null;
    let well2Pad: THREE.Mesh | null = null;
    let well2Outline: THREE.LineLoop | null = null;
    let well2Light: THREE.PointLight | null = null;

    if (props.well2Index != null) {
      const w2 = props.well2Index;
      const wi2 = w2 % nx;
      const wj2 = Math.floor(w2 / nx);
      const x0 = (wi2 / nx - 0.5) * sizeX;
      const x1 = ((wi2 + 1) / nx - 0.5) * sizeX;
      const z0 = (wj2 / ny - 0.5) * sizeY;
      const z1 = ((wj2 + 1) / ny - 0.5) * sizeY;
      const pts = [
        new THREE.Vector3(x0, thick + 0.012, z0),
        new THREE.Vector3(x1, thick + 0.012, z0),
        new THREE.Vector3(x1, thick + 0.012, z1),
        new THREE.Vector3(x0, thick + 0.012, z1),
      ];
      well2Outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: well2Hex, transparent: true, opacity: 0.95 }),
      );
      block.add(well2Outline);

      well2Group = new THREE.Group();
      well2Pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.15, 16),
        new THREE.MeshStandardMaterial({
          color: well2Hex,
          emissive: well2Hex,
          emissiveIntensity: 0.9,
          roughness: 0.35,
        }),
      );
      well2Pipe.position.y = thick + 0.575;
      well2Group.add(well2Pipe);
      well2CapMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 16, 16),
        new THREE.MeshBasicMaterial({ color: well2Cap }),
      );
      well2CapMesh.position.y = thick + 1.15;
      well2Group.add(well2CapMesh);
      well2Pad = new THREE.Mesh(
        new THREE.RingGeometry(0.09, 0.13, 40),
        new THREE.MeshBasicMaterial({ color: well2Hex, side: THREE.DoubleSide }),
      );
      well2Pad.rotation.x = -Math.PI / 2;
      well2Pad.position.y = thick + 0.012;
      block.add(well2Pad);
      block.add(well2Group);

      well2Light = new THREE.PointLight(well2Hex, 10, 8, 2);
      scene.add(well2Light);
    }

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

      for (let k = 0; k < count; k++) {
        for (let v = 0; v < 4; v++) setCol(topColArr, 4 * k + v, cur[k]);
      }
      for (const sc of sideCells) {
        const val = cur[sc.k] ?? 0;
        for (let v = 0; v < 4; v++) setCol(sideColArr, sc.start + v, val, v < 2 ? 1 : 0.22);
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

      const w = Math.max(0, Math.min(count - 1, wellRef.current));
      const wi = w % nx;
      const wj = Math.floor(w / nx);
      const wx = ((wi + 0.5) / nx - 0.5) * sizeX;
      const wz = ((wj + 0.5) / ny - 0.5) * sizeY;
      wellGroup.position.set(wx, 0, wz);
      pad.position.set(wx, thick + 0.012, wz);

      if (well2Group && props.well2Index != null) {
        const w2 = props.well2Index;
        const wi2 = w2 % nx;
        const wj2 = Math.floor(w2 / nx);
        const wx2 = ((wi2 + 0.5) / nx - 0.5) * sizeX;
        const wz2 = ((wj2 + 0.5) / ny - 0.5) * sizeY;
        well2Group.position.set(wx2, 0, wz2);
        well2Pad?.position.set(wx2, thick + 0.012, wz2);
        well2Light?.position.set(wx2, thick + 1.5, wz2);
      }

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
      (wellOutline.geometry as THREE.BufferGeometry).dispose();
      (wellOutline.material as THREE.Material).dispose();
      well2Outline?.geometry.dispose();
      (well2Outline?.material as THREE.Material | undefined)?.dispose();
      well2Pipe?.geometry.dispose();
      (well2Pipe?.material as THREE.Material | undefined)?.dispose();
      well2CapMesh?.geometry.dispose();
      (well2CapMesh?.material as THREE.Material | undefined)?.dispose();
      well2Pad?.geometry.dispose();
      (well2Pad?.material as THREE.Material | undefined)?.dispose();
      if (well2Light) scene.remove(well2Light);
      pipe.geometry.dispose();
      (pipe.material as THREE.Material).dispose();
      cap.geometry.dispose();
      (cap.material as THREE.Material).dispose();
      pad.geometry.dispose();
      (pad.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="three-stage">
      <div className="three-canvas" ref={boxRef} />
      {err ? <div className="three-error">{err}</div> : null}
      <div className="three-hint">drag untuk orbit · scroll untuk zoom</div>
    </div>
  );
}
