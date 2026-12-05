import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import FaceDots from '../../components/common/FaceDots';
import { CATEGORIES } from '../../constants/products';
import { SKIN_ISSUES, SKIN_TYPES, formatRelative, parseScanDate } from '../../constants/skin';
import './AdminDashboard.css';

const label = (key) => SKIN_TYPES[key] ?? SKIN_ISSUES[key] ?? key;

const formatCount = new Intl.NumberFormat('id-ID');
const formatToday = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' });

// Backend menghitung jenis kulit dan masalah kulit dalam satu daftar; di sini dipisah
// karena tiap scan punya satu jenis kulit tapi bisa punya beberapa masalah.
const splitDistribution = (distribution) => {
  const rows = Object.entries(distribution).sort((a, b) => b[1] - a[1]);
  return {
    types: rows.filter(([key]) => key in SKIN_TYPES),
    issues: rows.filter(([key]) => !(key in SKIN_TYPES)),
  };
};

// Bar per masalah kulit, tetap berupa tabel supaya terbaca pembaca layar
const IssueChart = ({ rows, totalScans }) => {
  if (!rows.length) return <p className="dash-note">Belum ada masalah kulit yang terdeteksi.</p>;
  const max = rows[0][1];
  return (
    <table className="dash-chart">
      <caption className="dash-sr-only">Jumlah scan per masalah kulit, dari yang terbanyak</caption>
      <thead className="dash-sr-only">
        <tr>
          <th scope="col">Masalah kulit</th>
          <th scope="col">Jumlah scan</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([key, count]) => (
          <tr key={key}>
            <th scope="row" className="dash-chart-label">{label(key)}</th>
            <td>
              <div className="dash-chart-cell">
                <span className="dash-bar" style={{ '--bar': `${(count / max) * 100}%` }} aria-hidden="true" />
                <span className="dash-chart-value">
                  {formatCount.format(count)}
                  <span className="dash-chart-share"> · {Math.round((count / totalScans) * 100)}% scan</span>
                </span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

// Satu batang 100% dibagi per jenis kulit. "Belum pasti" bertekstur titik.
const TypeStrip = ({ rows }) => {
  if (!rows.length) return <p className="dash-note">Belum ada jenis kulit yang tercatat.</p>;
  const total = rows.reduce((sum, [, count]) => sum + count, 0);
  return (
    <div className="dash-types">
      <div className="dash-types-bar" aria-hidden="true">
        {rows.map(([key, count]) => (
          <span key={key} className={`dash-type-${key}`} style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="dash-types-legend">
        {rows.map(([key, count]) => (
          <li key={key}>
            <span className={`dash-swatch dash-type-${key}`} aria-hidden="true" />
            {label(key)}
            <strong>{formatCount.format(count)}</strong>
            <span className="dash-types-share">{Math.round((count / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const RecentScans = ({ scans }) => (
  <ul className="dash-recent">
    {scans.map((scan) => {
      const date = parseScanDate(scan.scan_date);
      const issues = scan.conditions_detected.filter((key) => !(key in SKIN_TYPES));
      const type = scan.conditions_detected.find((key) => key in SKIN_TYPES);
      return (
        <li key={scan.id}>
          <div className="dash-recent-head">
            <strong>{scan.username || scan.email || 'Pengguna terhapus'}</strong>
            <time dateTime={date.toISOString()} title={date.toLocaleString('id-ID')}>
              {formatRelative(date)}
            </time>
          </div>
          <p className="dash-recent-body">
            {type && <span>Kulit {label(type).toLowerCase()}</span>}
            {issues.length ? (
              <span className="dash-recent-issues">{issues.map(label).join(', ')}</span>
            ) : (
              <span>Tanpa masalah kulit</span>
            )}
          </p>
        </li>
      );
    })}
  </ul>
);

// Ringkasan katalog dari GET /api/admin/products: jumlah per kategori dan data yang perlu dilengkapi
const Catalog = ({ products }) => {
  const perCategory = Object.keys(CATEGORIES).map((key) => [key, products.filter((p) => p.category === key).length]);
  const noIngredients = products.filter((p) => !p.active_ingredients?.trim()).length;
  const unverified = products.filter((p) => !p.bpom_verified).length;

  return (
    <div className="dash-catalog-body">
      <dl className="dash-categories">
        {perCategory.map(([key, count]) => (
          <div key={key}>
            <dt>{CATEGORIES[key]}</dt>
            <dd>{formatCount.format(count)}</dd>
          </div>
        ))}
      </dl>

      <ul className="dash-checks">
        <li className={noIngredients ? 'is-open' : ''}>
          <strong>{formatCount.format(noIngredients)}</strong>
          <span>
            {noIngredients
              ? 'produk belum punya bahan aktif, jadi tidak bisa dicocokkan dengan hasil scan.'
              : 'produk tanpa bahan aktif. Semua produk bisa dicocokkan dengan hasil scan.'}
          </span>
        </li>
        <li className={unverified ? 'is-open' : ''}>
          <strong>{formatCount.format(unverified)}</strong>
          <span>
            {unverified
              ? 'nomor BPOM belum dicek di cekbpom.pom.go.id.'
              : 'nomor BPOM yang belum dicek. Semua nomor sudah diverifikasi.'}
          </span>
        </li>
      </ul>
    </div>
  );
};

const AdminDashboard = () => {
  const [stats, setStats] = useState(null);
  const [products, setProducts] = useState(null);
  const [status, setStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);

  // Katalog dimuat terpisah: kalau gagal, statistik scan tetap tampil
  useEffect(() => {
    let active = true;
    Promise.allSettled([api.get('/admin/stats'), api.get('/admin/products')]).then(([statsRes, productsRes]) => {
      if (!active) return;
      setProducts(productsRes.status === 'fulfilled' ? productsRes.value.data : null);
      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value.data);
        setStatus('ready');
      } else {
        setStatus('error');
      }
    });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const retry = () => {
    setStatus('loading');
    setReloadKey((key) => key + 1);
  };

  const latest = stats?.recent_scans[0];
  const { types, issues } = splitDistribution(stats?.condition_distribution ?? {});

  return (
    <div className="admin-dashboard">
      <header className="dash-header">
        <div>
          <h1>Dashboard</h1>
          <p className="dash-lead">Ringkasan pemakaian WajahKu dan kondisi katalog produk.</p>
        </div>
        <p className="dash-today">{formatToday.format(new Date())}</p>
      </header>

      <div aria-live="polite">
        {status === 'loading' && (
          <div className="dash-loading" role="status">
            <span className="dash-sr-only">Memuat dashboard…</span>
            <div className="dash-placeholder dash-placeholder-band" />
            <div className="dash-placeholder dash-placeholder-block" />
          </div>
        )}

        {status === 'error' && (
          <div className="dash-message">
            <p>Statistik belum bisa dimuat. Periksa koneksi lalu coba lagi.</p>
            <button type="button" className="dash-retry" onClick={retry}>Coba lagi</button>
          </div>
        )}

        {status === 'ready' && (
          <>
            <section className="dash-overview" aria-label="Ringkasan">
              <div className="dash-overview-lead">
                <p className="dash-overview-label">Total scan</p>
                <p className="dash-overview-value">{formatCount.format(stats.total_scans)}</p>
                <p className="dash-overview-note">
                  {latest ? `Scan terakhir ${formatRelative(parseScanDate(latest.scan_date))}` : 'Belum ada scan'}
                </p>
              </div>
              <dl className="dash-figures">
                <div>
                  <dt>Pengguna</dt>
                  <dd>{formatCount.format(stats.total_users)}</dd>
                  <p>termasuk akun admin</p>
                </div>
                <div>
                  <dt>Produk</dt>
                  <dd>{formatCount.format(stats.total_products)}</dd>
                  <p>di katalog</p>
                </div>
                <div>
                  <dt>Ulasan produk</dt>
                  <dd>{formatCount.format(stats.total_reviews)}</dd>
                  <p>hanya baca</p>
                </div>
              </dl>
            </section>

            {stats.total_scans > 0 ? (
              <div className="dash-grid">
                <section className="dash-conditions" aria-labelledby="dash-issues-title">
                  <h2 id="dash-issues-title">Masalah kulit yang terdeteksi</h2>
                  <p className="dash-note">Satu scan bisa punya lebih dari satu masalah.</p>
                  <IssueChart rows={issues} totalScans={stats.total_scans} />

                  <h2 id="dash-types-title" className="dash-subhead">Jenis kulit pengguna</h2>
                  <p className="dash-note">Dari kuesioner sebelum foto, satu per scan.</p>
                  <TypeStrip rows={types} />
                </section>

                <section className="dash-recent-wrap" aria-labelledby="dash-recent-title">
                  <h2 id="dash-recent-title">Scan terbaru</h2>
                  <RecentScans scans={stats.recent_scans} />
                </section>
              </div>
            ) : (
              <section className="dash-empty" aria-labelledby="dash-empty-title">
                <div className="dash-empty-face">
                  <FaceDots mood="idle" />
                </div>
                <div>
                  <h2 id="dash-empty-title">Belum ada scan</h2>
                  <p>
                    Distribusi masalah kulit, jenis kulit, dan daftar scan terbaru muncul di sini setelah
                    pengguna menyelesaikan scan pertama.
                  </p>
                  <p>Sambil menunggu, pastikan setiap produk di katalog punya bahan aktif.</p>
                </div>
              </section>
            )}

            <section className="dash-catalog" aria-labelledby="dash-catalog-title">
              <div className="dash-section-head">
                <h2 id="dash-catalog-title">Katalog produk</h2>
                <Link to="/admin/products" className="dash-link">Kelola produk</Link>
              </div>
              {products ? (
                <Catalog products={products} />
              ) : (
                <p className="dash-note">Ringkasan katalog belum bisa dimuat. Buka halaman Produk untuk melihat datanya.</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
