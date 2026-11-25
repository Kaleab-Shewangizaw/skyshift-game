import { useLayoutEffect, useRef, useState } from 'react';

/** Heights of the HUD bars over the canvas, so the camera frames the gap. */
export const useInsets = () => {
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    const measure = () =>
      setInsets({
        top: top.current?.offsetHeight ?? 0,
        bottom: bottom.current?.offsetHeight ?? 0,
      });
    measure();
    const ro = new ResizeObserver(measure);
    if (top.current) ro.observe(top.current);
    if (bottom.current) ro.observe(bottom.current);
    return () => ro.disconnect();
  }, []);
  return { top, bottom, insets };
};
