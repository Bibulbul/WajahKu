import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api, { fileUrl } from '../../services/api';
import FaceDots from '../../components/common/FaceDots';
import Icon from '../../components/common/Icon';
import TrendChart from '../../components/home/TrendChart';
import { HeroOrbit, ProductArt, TipArt } from '../../components/home/HomeArt';
import { SKIN_ISSUES, SKIN_TYPES, parseScanDate } from '../../constants/skin';
import { CATEGORIES, formatPrice } from '../../constants/products';
import './UserHome.css';

// Semua angka beranda datang dari GET /api/dashboard (routes/dashboard.py).
// Skor kulit dihitung di services/skin_score.py dari masalah kulit yang terdeteksi.

const ISSUE_ICONS = {
  jerawat: 'dots',
  komedo: 'dots',
  flek: 'sun',
  pori: 'drop',
  kusam: 'sparkle',
  kemerahan: 'heart',
  kerutan: 'wave',
  kantung_mata: 'eye',
};

const RANGES = [
  { months: 3, label: '3 Bulan Terakhir' },
  { months: 6, label: '6 Bulan Terakhir' },
  { months: 12, label: '12 Bulan Terakhir' },
];

const formatDate = (value, style = 'medium') =>
  parseScanDate(value).toLocaleDateString('id-ID', { dateStyle: style });

const scoreTone = (score) => (score >= 70 ? 'is-good' : 'is-watch');

/* ---------- Bagian kecil ---------- */

const CardHead = ({ id, icon, title, action }) => (
  <div className="card-head">
    <h2 id={id}>
      {icon ? (
        <span className="card-head-icon">
          <Icon name={icon} size={20} />
        </span>
      ) : (
        <span className="card-head-bar" aria-hidden="true" />
      )}
      {title}
    </h2>
    {action}
  </div>
);

const MoreLink = ({ to, children }) => (
  <Link to={to} className="more-link">
    {children} <Icon name="arrowRight" size={16} />
  </Link>
);

const ScoreRing = ({ score }) => {
  const r = 34;
  const length = 2 * Math.PI * r;
  return (
    <svg className="score-ring" viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r={r} className="score-ring-track" />
      <circle
        cx="40"
        cy="40"
        r={r}
        className="score-ring-value"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - score / 100)}
        transform="rotate(-90 40 40)"
      />
    </svg>
  );
};

const Skeleton = ({ className = '' }) => <div className={`card skeleton ${className}`} aria-hidden="true" />;

/* ---------- Kartu ---------- */

const LatestCard = ({ latest }) => {
  const [photoFailed, setPhotoFailed] = useState(false);

  if (!latest) {
    return (
      <article className="card latest-card is-empty" aria-labelledby="latest-title">
        <CardHead id="latest-title" title="Aktivitas Terakhir" />
        <div className="latest-empty">
          <div className="latest-empty-face">
            <FaceDots mood="idle" />
          </div>
          <div>
            <p className="latest-empty-title">Belum ada scan</p>
            <p>Hasil scan pertamamu akan muncul di sini, lengkap dengan jenis kulit dan masalah yang terdeteksi.</p>
            <Link to="/user/camera" className="btn-primary latest-empty-cta">
              <Icon name="scan" size={18} /> Scan sekarang
            </Link>
          </div>
        </div>
      </article>
    );
  }

  const skinType = latest.skin_type ? SKIN_TYPES[latest.skin_type] : null;

  return (
    <article className="card latest-card" aria-labelledby="latest-title">
      <CardHead id="latest-title" title="Aktivitas Terakhir" action={<MoreLink to="/user/history">Lihat Semua</MoreLink>} />

      <div className="latest-body">
        <div className="latest-photo">
          {photoFailed ? (
            <div className="latest-photo-fallback">
              <FaceDots mood="idle" />
            </div>
          ) : (
            <img src={fileUrl(latest.photo_path)} alt="Foto scan terakhir" onError={() => setPhotoFailed(true)} />
          )}
          <span className="latest-date-badge">
            <Icon name="calendar" size={16} />
            {formatDate(latest.scan_date)}
          </span>
        </div>

        <div className="latest-info">
          <span className={`status-chip ${scoreTone(latest.score)}`}>
            <Icon name={latest.score >= 70 ? 'check' : 'alert'} size={16} strokeWidth={2.4} />
            {latest.score_label}
          </span>

          <p className="latest-label">Jenis Kulit</p>
          <p className="latest-type">{skinType ?? 'Tidak tercatat'}</p>

          <p className="latest-label latest-issues-title">Masalah Kulit yang Terdeteksi</p>
          {latest.issues.length ? (
            <ul className="issue-chips">
              {latest.issues.map((issue) => (
                <li key={issue.key}>
                  <Icon name={ISSUE_ICONS[issue.key] ?? 'dots'} size={16} />
                  {SKIN_ISSUES[issue.key] ?? issue.key}
                </li>
              ))}
            </ul>
          ) : (
            <p className="latest-clear">
              <Icon name="sparkle" size={16} filled /> Tidak ada masalah yang terdeteksi
            </p>
          )}

          {latest.acne_count > 0 && (
            <p className="latest-acne">Sekitar {latest.acne_count} jerawat ditandai di foto.</p>
          )}

          <Link to={`/user/results/${latest.id}`} className="btn-primary latest-open">
            Lihat hasil lengkap <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
};

const StatTiles = ({ data }) => {
  const tiles = [
    { icon: 'scan', value: data.total_scans, label: 'Total Scan' },
    { icon: 'drop', value: data.skin_type ? SKIN_TYPES[data.skin_type] : '–', label: 'Jenis Kulit' },
    {
      icon: 'calendar',
      value: data.first_scan_date ? formatDate(data.first_scan_date) : 'Belum ada',
      label: 'Scan Pertama',
    },
  ];
  return (
    <ul className="stat-tiles" aria-label="Ringkasan">
      {tiles.map((tile) => (
        <li key={tile.label} className="card stat-tile">
          <span className="stat-icon">
            <Icon name={tile.icon} size={26} />
          </span>
          <span className="stat-text">
            <strong>{tile.value}</strong>
            <span>{tile.label}</span>
          </span>
        </li>
      ))}
    </ul>
  );
};

const TrendCard = ({ data }) => {
  const [months, setMonths] = useState(6);
  const trend = data.trend.slice(-months);
  const hasPoints = trend.some((m) => m.score !== null);
  const latest = data.latest;
  const change = data.score_change;

  return (
    <article className="card trend-card" aria-labelledby="trend-title">
      <CardHead
        id="trend-title"
        title="Perkembangan Kondisi Kulit"
        action={
          <label className="range-select">
            <span className="sr-only">Rentang waktu</span>
            <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {RANGES.map((r) => (
                <option key={r.months} value={r.months}>
                  {r.label}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={16} />
          </label>
        }
      />

      <div className="trend-body">
        <div className="trend-plot">
          <TrendChart data={trend} />
          {!hasPoints && (
            <p className="trend-empty">
              {data.total_scans ? 'Belum ada scan di rentang ini.' : 'Grafik muncul setelah scan pertamamu.'}
            </p>
          )}
        </div>

        <div className="score-panel">
          <p className="score-title">
            <Icon name="sparkle" size={16} filled /> Skor Kulit
          </p>
          {latest ? (
            <>
              <div className="score-figure">
                <ScoreRing score={latest.score} />
                <p>
                  <strong>{latest.score}</strong>
                  <span>/100</span>
                </p>
              </div>
              <span className={`status-chip ${scoreTone(latest.score)}`}>{latest.score_label}</span>
              {change !== null && (
                <p className={`score-change${change < 0 ? ' is-down' : ''}`}>
                  {change === 0 ? 'Sama' : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)} poin`} dari scan
                  sebelumnya
                </p>
              )}
            </>
          ) : (
            <p className="score-none">Skor muncul setelah scan pertama.</p>
          )}
          <p className="score-note">Dihitung dari masalah kulit yang terdeteksi, bukan penilaian dokter.</p>
        </div>
      </div>
    </article>
  );
};

const TopIssuesCard = ({ data }) => {
  const max = data.top_issues[0]?.count ?? 0;
  return (
    <article className="card issues-card" aria-labelledby="issues-title">
      <CardHead id="issues-title" icon="trend" title="Masalah Tersering" />
      {data.top_issues.length ? (
        <ul className="issue-bars">
          {data.top_issues.map((issue) => (
            <li key={issue.key}>
              <span className="issue-bar-icon">
                <Icon name={ISSUE_ICONS[issue.key] ?? 'dots'} size={16} />
              </span>
              <span className="issue-bar-name">{SKIN_ISSUES[issue.key] ?? issue.key}</span>
              <span className="issue-bar-track" aria-hidden="true">
                <span style={{ width: `${(issue.count / max) * 100}%` }} />
              </span>
              <span className="issue-bar-count">
                {issue.count}×<span className="sr-only"> dari {data.total_scans} scan</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-empty">
          {data.total_scans ? 'Belum ada masalah kulit yang terdeteksi. Pertahankan!' : 'Muncul setelah kamu melakukan scan.'}
        </p>
      )}
    </article>
  );
};

const TipCard = ({ tip, latestId }) => (
  <article className="card tip-card" aria-labelledby="tip-title">
    <div className="tip-copy">
      <h2 id="tip-title">
        <span className="tip-bulb">
          <Icon name="bulb" size={22} />
        </span>
        Tips Perawatan Hari Ini
      </h2>
      {tip ? (
        <>
          {tip.condition_type in SKIN_ISSUES || tip.condition_type in SKIN_TYPES ? (
            <span className="tip-for">
              Untuk {(SKIN_ISSUES[tip.condition_type] ?? `kulit ${SKIN_TYPES[tip.condition_type]}`).toLowerCase()}
            </span>
          ) : null}
          <p className="tip-title">{tip.step_title}</p>
          <p className="tip-text">{tip.step_description}</p>
        </>
      ) : (
        <p className="tip-text">Gunakan tabir surya setiap pagi, bahkan saat cuaca mendung.</p>
      )}
      <Link to={latestId ? `/user/results/${latestId}` : '/user/camera'} className="btn-primary tip-cta">
        {latestId ? 'Lihat rutinitas lengkap' : 'Mulai scan'} <Icon name="arrowRight" size={16} />
      </Link>
    </div>
    <div className="tip-illustration">
      <TipArt />
    </div>
  </article>
);

const ProductsCard = ({ products, latestId }) => {
  const detailTo = latestId ? `/user/results/${latestId}` : '/user/camera';
  return (
    <article className="card products-card" aria-labelledby="products-title">
      <CardHead
        id="products-title"
        icon="bag"
        title="Rekomendasi Skincare"
        action={<MoreLink to={detailTo}>Lihat Detail</MoreLink>}
      />
      {!latestId && <p className="products-hint">Produk dasar dengan rating tertinggi. Scan wajah untuk rekomendasi yang pas.</p>}
      <ul className="hp-list">
        {products.map((p) => {
          const reason = p.reasons?.[0];
          return (
            <li key={p.id} className="hp-item">
              <div className="hp-thumb">
                {p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <ProductArt category={p.category} />}
              </div>
              <div className="hp-info">
                <span className="hp-category">{CATEGORIES[p.category] ?? p.category}</span>
                <p className="hp-name" title={p.name}>
                  {p.name}
                </p>
                <p className="hp-brand">{p.brand}</p>
                {reason && (
                  <p className="hp-reason">Cocok untuk {(SKIN_ISSUES[reason.condition] ?? SKIN_TYPES[reason.condition] ?? reason.condition).toLowerCase()}</p>
                )}
                <div className="hp-meta">
                  <span className="hp-rating">
                    <Icon name="star" size={15} filled />
                    {p.review_count > 0 ? p.avg_rating.toFixed(1) : 'Baru'}
                  </span>
                  <span className="hp-price">{formatPrice.format(p.price)}</span>
                </div>
              </div>
              <Link to={detailTo} className="hp-cta" aria-label={`${latestId ? 'Detail' : 'Scan dulu untuk'} ${p.name}`}>
                {latestId ? 'Detail' : 'Scan dulu'}
              </Link>
            </li>
          );
        })}
      </ul>
    </article>
  );
};

/* ---------- Halaman ---------- */

const UserHome = () => {
  const { user } = useOutletContext() ?? {};
  // Saat tombol scan disorot, wajah ikut melirik ke tombol itu
  const [ctaActive, setCtaActive] = useState(false);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);

  // 401 sudah ditangani interceptor di api.js
  useEffect(() => {
    let active = true;
    api
      .get('/dashboard')
      .then(({ data: body }) => {
        if (!active) return;
        setData(body);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const retry = () => {
    setStatus('loading');
    setReloadKey((key) => key + 1);
  };

  const ctaProps = {
    onMouseEnter: () => setCtaActive(true),
    onMouseLeave: () => setCtaActive(false),
    onFocus: () => setCtaActive(true),
    onBlur: () => setCtaActive(false),
  };

  // Maskot ikut keadaan data
  let mood = 'idle';
  if (ctaActive) mood = 'watching';
  else if (status === 'loading') mood = 'busy';
  else if (status === 'error') mood = 'sad';

  const latestId = data?.latest?.id;

  return (
    <div className="user-home">
      <section className="home-hero" aria-labelledby="home-hero-title">
        <svg className="home-hero-waves" viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 300C200 240 360 360 600 300S980 200 1200 250V400H0Z" />
          <path d="M0 340C260 300 420 390 700 340S1020 290 1200 320V400H0Z" />
        </svg>

        <div className="home-hero-copy">
          {user?.username && (
            <p className="home-greeting home-rise" style={{ '--rise-order': 0 }}>
              <Icon name="sparkle" size={16} filled /> Halo, {user.username}!
            </p>
          )}
          <h1 id="home-hero-title" className="home-rise" style={{ '--rise-order': 1 }}>
            Siap cek kulitmu <span className="home-hero-accent">hari ini?</span>
          </h1>
          <p className="home-lead home-rise" style={{ '--rise-order': 2 }}>
            Jawab empat pertanyaan singkat dan kirim satu foto wajah. WajahKu menentukan jenis kulitmu,
            memeriksa dahi, bawah mata, hidung, pipi, dan dagu, lalu memberi rekomendasi perawatan yang tepat.
          </p>
          <div className="home-actions home-rise" style={{ '--rise-order': 3 }}>
            <Link to="/user/camera" className="btn-primary home-cta" {...ctaProps}>
              <Icon name="scan" size={20} /> Mulai Scan Wajah <Icon name="arrowRight" size={18} />
            </Link>
            <Link to="/user/history" className="home-cta-ghost">
              <Icon name="history" size={18} /> Riwayat scan
            </Link>
          </div>
          <ul className="home-steps home-rise" style={{ '--rise-order': 4 }}>
            <li>
              <Icon name="check" size={16} strokeWidth={2.4} /> 4 pertanyaan singkat
            </li>
            <li>
              <Icon name="scan" size={16} /> 1 foto wajah
            </li>
            <li>
              <Icon name="shield" size={16} /> Produk ber-BPOM
            </li>
          </ul>
        </div>

        <div className="home-face">
          <HeroOrbit>
            <FaceDots mood={mood} lookDirection={{ x: -1, y: 0.6 }} />
          </HeroOrbit>
        </div>
      </section>

      {status === 'error' && (
        <div className="card home-error" role="alert">
          <Icon name="alert" size={22} />
          <p>Data beranda belum bisa dimuat.</p>
          <button type="button" className="home-retry" onClick={retry}>
            Coba lagi
          </button>
        </div>
      )}

      {status === 'loading' && (
        <div className="home-grid" role="status">
          <span className="sr-only">Memuat beranda…</span>
          <div className="home-col">
            <Skeleton className="is-latest" />
            <Skeleton className="is-issues" />
          </div>
          <div className="home-col">
            <div className="stat-tiles">
              <Skeleton className="is-stat" />
              <Skeleton className="is-stat" />
              <Skeleton className="is-stat" />
            </div>
            <Skeleton className="is-trend" />
          </div>
          <Skeleton className="is-tip" />
          <Skeleton className="is-products" />
        </div>
      )}

      {status === 'ready' && data && (
        <div className="home-grid data-enter">
          <div className="home-col">
            <LatestCard latest={data.latest} />
            <TopIssuesCard data={data} />
          </div>
          <div className="home-col">
            <StatTiles data={data} />
            <TrendCard data={data} />
          </div>
          <TipCard tip={data.tip} latestId={latestId} />
          <ProductsCard products={data.products} latestId={latestId} />
        </div>
      )}

      <footer className="home-note">
        <Icon name="shield" size={18} />
        <p>
          Hasil WajahKu adalah perkiraan AI, bukan diagnosis dokter. Kalau ada keluhan kulit yang mengganggu,
          periksakan ke dokter kulit.
        </p>
      </footer>
    </div>
  );
};

export default UserHome;
