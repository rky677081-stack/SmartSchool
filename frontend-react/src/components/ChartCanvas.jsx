import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export function ChartCanvas({ type = 'bar', data, options, ariaLabel, emptyMessage = '' }) {
  const canvasRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (instanceRef.current) {
      instanceRef.current.destroy();
      instanceRef.current = null;
    }

    instanceRef.current = new Chart(canvas.getContext('2d'), {
      type,
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        ...options,
      },
    });

    return () => {
      if (instanceRef.current) {
        instanceRef.current.destroy();
        instanceRef.current = null;
      }
    };
  }, [type, data, options]);

  return (
    <>
      <div className="chart-wrapper">
        <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />
      </div>
      {emptyMessage ? <p className="chart-empty-note">{emptyMessage}</p> : null}
    </>
  );
}
