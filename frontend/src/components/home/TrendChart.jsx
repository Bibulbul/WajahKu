import { useEffect, useId, useRef, useState } from 'react';
import './TrendChart.css';

// Grafik garis skor kulit per bulan (satu seri, jadi tanpa legenda: judul kartu yang menamainya).
// data: [{ month: 'YYYY-MM', score: 0-100 | null, scans }] dari /api/dashboard.
// Bulan tanpa scan dilompati, garis tetap menyambung titik yang ada.

// Digambar dalam piksel sesuai ukuran kotaknya (bukan diskalakan), supaya teks sumbu tetap 12px
const PAD = { top: 22, right: 18, bottom: 30, left: 36 };
const MIN_H = 220;
const TICKS = [0, 25, 50, 75, 100];

const monthDate = (key) => new Date(`${key}-01T00:00:00Z`);
const shortMonth = (key) =>
  monthDate(key).toLocaleDateString('id-ID', { month: 'short', timeZone: 'UTC' }).replace('.', '');
const longMonth = (key) =>
  monthDate(key).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const TrendChart = ({ data }) => {
  const [active, setActive] = useState(null);
  const [size, setSize] = useState({ w: 520, h: MIN_H });
  const boxRef = useRef(null);
  const gradientId = useId();

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(240, Math.round(width)), h: Math.max(MIN_H, Math.round(height)) });
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const PLOT_W = W - PAD.left - PAD.right;
  const PLOT_H = H - PAD.top - PAD.bottom;

  const n = data.length;
  const step = n > 1 ? PLOT_W / (n - 1) : 0;
  const x = (i) => PAD.left + (n > 1 ? i * step : PLOT_W / 2);
  const y = (score) => PAD.top + (1 - score / 100) * PLOT_H;

  const points = data
    .map((d, i) => (d.score === null ? null : { ...d, i, cx: x(i), cy: y(d.score) }))
    .filter(Boolean);
  const last = points[points.length - 1];

  const line = points.map((p, k) => `${k ? 'L' : 'M'}${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`).join(' ');
  const baseline = PAD.top + PLOT_H;
  const area =
    points.length > 1
      ? `${line} L${last.cx.toFixed(1)} ${baseline} L${points[0].cx.toFixed(1)} ${baseline} Z`
      : null;

  const hovered = active === null ? null : data[active];

  return (
    <div className="trend-chart" ref={boxRef} onPointerLeave={() => setActive(null)}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="trend-svg" role="img" aria-label="Grafik skor kulit per bulan">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--pink-300)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--pink-300)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {TICKS.map((t) => (
          <g key={t} className="trend-grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 10} y={y(t)} dy="0.35em" textAnchor="end">
              {t}
            </text>
          </g>
        ))}

        {data.map((d, i) => (
          <text key={d.month} className="trend-month" x={x(i)} y={H - 8} textAnchor="middle">
            {shortMonth(d.month)}
          </text>
        ))}

        {hovered && <line className="trend-crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={baseline} />}

        {area && <path d={area} fill={`url(#${gradientId})`} />}
        {points.length > 1 && <path className="trend-line" d={line} />}

        {points.map((p) => (
          <circle
            key={p.month}
            className={`trend-point${p === last ? ' is-last' : ''}${active === p.i ? ' is-active' : ''}`}
            cx={p.cx}
            cy={p.cy}
            r={p === last || active === p.i ? 6 : 5}
          />
        ))}

        {/* Label langsung hanya untuk titik terbaru */}
        {last && active === null && (
          <text className="trend-last-label" x={last.cx} y={last.cy - 14} textAnchor="middle">
            {last.score}
          </text>
        )}

        {/* Area sentuh per bulan, lebih lebar dari titiknya */}
        {data.map((d, i) => (
          <rect
            key={d.month}
            className="trend-hit"
            x={x(i) - (n > 1 ? step / 2 : PLOT_W / 2)}
            y={PAD.top}
            width={n > 1 ? step : PLOT_W}
            height={PLOT_H}
            onPointerEnter={() => setActive(i)}
            onPointerDown={() => setActive(i)}
          />
        ))}
      </svg>

      {hovered && (
        <div
          className={`trend-tooltip${x(active) > W * 0.7 ? ' is-left' : ''}`}
          style={{
            left: `${(x(active) / W) * 100}%`,
            top: `${((hovered.score === null ? PAD.top + PLOT_H / 2 : y(hovered.score)) / H) * 100}%`,
          }}
          role="status"
        >
          <span className="trend-tooltip-month">{longMonth(hovered.month)}</span>
          {hovered.score === null ? (
            <span>Belum ada scan</span>
          ) : (
            <>
              <strong>Skor {hovered.score}</strong>
              <span>
                {hovered.scans} scan{hovered.scans > 1 ? ', dirata-rata' : ''}
              </span>
            </>
          )}
        </div>
      )}

      {/* Versi tabel untuk pembaca layar */}
      <table className="sr-only">
        <caption>Skor kulit rata-rata per bulan</caption>
        <thead>
          <tr>
            <th scope="col">Bulan</th>
            <th scope="col">Skor</th>
            <th scope="col">Jumlah scan</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}>
              <th scope="row">{longMonth(d.month)}</th>
              <td>{d.score ?? 'Belum ada scan'}</td>
              <td>{d.scans}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default TrendChart;
