import { useEffect, useRef } from 'react';
import { drawFlight } from './drawFlight';

export default function SleighCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    let frame = 0;
    let width = 0;
    let height = 0;
    let ratio = 1;

    function paint(now) {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      if (width && height) drawFlight(context, width, height, reducedMotion.matches ? 0 : (now - start) / 1000, reducedMotion.matches);
      if (!reducedMotion.matches) frame = window.requestAnimationFrame(paint);
    }

    function resize() {
      window.cancelAnimationFrame(frame);
      const box = canvas.getBoundingClientRect();
      width = box.width;
      height = box.height;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      paint(performance.now());
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    reducedMotion.addEventListener('change', resize);
    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener('change', resize);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas className="sleigh-canvas" ref={canvasRef} aria-hidden="true" />;
}
