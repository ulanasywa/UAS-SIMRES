import { useEffect, useRef, useState } from "react";

/** Angka yang menghitung naik dari nilai sebelumnya ke target (ease-out cubic). */
export function useAnimatedNumber(target: number, duration = 850): number {
  const [val, setVal] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    let raf = 0;
    const from = current.current;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = from + (target - from) * e;
      current.current = v;
      setVal(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}
