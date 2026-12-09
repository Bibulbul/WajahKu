import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api, { fileUrl } from '../../services/api';
import FaceDots from '../../components/common/FaceDots';
import Modal from '../../components/common/Modal';
import { CATEGORIES, formatPrice } from '../../constants/products';
import { SKIN_ISSUES, SKIN_TYPES, formatRelative, parseScanDate } from '../../constants/skin';
import './Results.css';

// Jenis kulit dulu, lalu masalah kulit dari keyakinan AI tertinggi. Angkanya tidak
// ditampilkan supaya tidak terbaca sebagai tingkat kebenaran.
const orderConditions = (conditions) => {
  const entries = Object.entries(conditions);
  const types = entries.filter(([key]) => key in SKIN_TYPES);
  const issues = entries
    .filter(([key]) => !(key in SKIN_TYPES))
    .sort((a, b) => b[1].confidence - a[1].confidence);
  return { type: types[0] ?? null, issues, all: [...types, ...issues] };
};

const STACKED_QUERY = '(max-width: 640px)';

// Tingkat jerawat dari services/acne.py yang disertai saran ke dokter
const SEE_DOCTOR = ['sedang', 'berat', 'sangat berat'];

const formatRating = (value) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const formatList = new Intl.ListFormat('id', { type: 'conjunction' });

// Nama kondisi di tengah kalimat, mis. "untuk jerawat dan kulit berminyak"
const conditionPhrase = (key) =>
  key in SKIN_TYPES ? `kulit ${SKIN_TYPES[key].toLowerCase()}` : (SKIN_ISSUES[key] ?? key).toLowerCase();

// reasons dari services/recommend.py: satu bahan aktif per kondisi, satu bahan bisa untuk beberapa kondisi
const groupReasons = (reasons = []) => {
  const byIngredient = new Map();
  for (const { condition, ingredient } of reasons) {
    byIngredient.set(ingredient, [...(byIngredient.get(ingredient) ?? []), conditionPhrase(condition)]);
  }
  return [...byIngredient];
};

const Stars = ({ rating }) => (
  <span className="review-stars" role="img" aria-label={`${rating} dari 5`}>
    {'★'.repeat(rating)}
    <span className="review-stars-off">{'★'.repeat(5 - rating)}</span>
  </span>
);

// Ulasan hanya bisa dibaca: backend belum punya endpoint untuk menulis ulasan
const ReviewsDialog = ({ product, onClose }) => {
  const [reviews, setReviews] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get(`/products/${product.id}/reviews`)
      .then(({ data }) => active && setReviews(data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [product.id, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  return (
    <Modal title={`Ulasan ${product.name}`} onClose={onClose}>
      <p className="reviews-summary">
        <span aria-hidden="true">★ </span>
        {formatRating(product.avg_rating)} dari 5 · {product.review_count} ulasan
      </p>
      {failed ? (
        <div className="reviews-message">
          <p>Ulasan belum bisa dimuat. Periksa koneksi lalu coba lagi.</p>
          <button type="button" className="btn-secondary results-button" onClick={retry}>
            Coba lagi
          </button>
        </div>
      ) : !reviews ? (
        <p className="reviews-message" role="status">Memuat ulasan…</p>
      ) : reviews.length === 0 ? (
        <p className="reviews-message">Belum ada ulasan untuk produk ini.</p>
      ) : (
        <ul className="review-list">
          {reviews.map((review) => {
            const date = parseScanDate(review.review_date);
            return (
              <li key={review.id}>
                <div className="review-head">
                  <strong>{review.reviewer_name}</strong>
                  <Stars rating={review.rating} />
                </div>
                <time
                  className="review-date"
                  dateTime={date.toISOString()}
                  title={date.toLocaleDateString('id-ID', { dateStyle: 'long' })}
                >
                  {formatRelative(date)}
                </time>
                <p>{review.review_text}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
};

const ProductCard = ({ product }) => {
  const reasons = groupReasons(product.reasons);
  const [showReviews, setShowReviews] = useState(false);
  return (
    <li className="product-card">
      <span className="product-category">{CATEGORIES[product.category] ?? product.category}</span>
      <h3>{product.name}</h3>
      <p className="product-brand">{product.brand}</p>
      <p className="product-price">{formatPrice.format(product.price)}</p>
      {reasons.length > 0 ? (
        <ul className="product-reasons">
          {reasons.map(([ingredient, conditions]) => (
            <li key={ingredient}>
              <strong>{ingredient}</strong> untuk {formatList.format(conditions)}
            </li>
          ))}
        </ul>
      ) : (
        // Tanpa bahan yang cocok, backend mengisi slot dengan pembersih, pelembap, atau tabir surya
        <p className="product-reasons is-basic">Perawatan dasar untuk semua jenis kulit.</p>
      )}
      <div className="product-meta">
        {/* bpom_verified 0 = nomor dari data kurasi, belum dicocokkan di cekbpom.pom.go.id */}
        <span className={`product-bpom${product.bpom_verified ? '' : ' is-unverified'}`}>
          BPOM {product.bpom_number}
          {!product.bpom_verified && <span className="product-bpom-status"> · belum dicek</span>}
        </span>
        {product.review_count > 0 ? (
          <button
            type="button"
            className="product-rating product-rating-button"
            aria-label={`Lihat ${product.review_count} ulasan, rating ${formatRating(product.avg_rating)} dari 5`}
            onClick={() => setShowReviews(true)}
          >
            <span aria-hidden="true">★ </span>
            {formatRating(product.avg_rating)} dari 5
            <span className="product-reviews"> ({product.review_count} ulasan)</span>
          </button>
        ) : (
          <span className="product-rating product-reviews">Belum ada ulasan</span>
        )}
      </div>
      {showReviews && <ReviewsDialog product={product} onClose={() => setShowReviews(false)} />}
    </li>
  );
};

// Foto dengan lingkaran jerawat. boxes = [x0, y0, x1, y1, skor] dalam 0..1 terhadap foto itu.
const AcnePhoto = ({ src, alt, boxes, className = 'results-photo' }) => {
  const [size, setSize] = useState(null);
  return (
    <div className="results-photo-wrap">
      <img
        className={className}
        src={src}
        alt={alt}
        onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
      />
      {/* slice = object-fit: cover, jadi tanda tetap pas walau foto terpotong */}
      {boxes?.length > 0 && size && (
        <svg
          className="acne-marks"
          viewBox={`0 0 ${size[0]} ${size[1]}`}
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {boxes.map(([x0, y0, x1, y1], i) => (
            <ellipse
              key={i}
              cx={((x0 + x1) / 2) * size[0]}
              cy={((y0 + y1) / 2) * size[1]}
              rx={((x1 - x0) / 2) * size[0] + 6}
              ry={((y1 - y0) / 2) * size[1] + 6}
            />
          ))}
        </svg>
      )}
    </div>
  );
};

const SIDE_LABEL = { kiri: 'Samping kiri', kanan: 'Samping kanan' };

// Kalimat jumlah jerawat per foto. Tidak dijumlahkan: pipi bisa terlihat di dua foto sekaligus.
const acneSentence = (photos, severity) => {
  const counted = photos.filter((photo) => photo.acne);
  if (!counted.some((photo) => photo.acne.count > 0)) return 'Lokasi jerawat belum bisa ditandai di foto ini.';
  if (counted.length === 1) return `Sekitar ${counted[0].acne.count} jerawat ditandai di foto, tingkat ${severity}.`;
  const parts = counted.map(({ acne, where }, i) => `${acne.count}${i === 0 ? ' jerawat' : ''} di ${where}`);
  return `Ditandai ${formatList.format(parts)}. Tingkat keseluruhan: ${severity}.`;
};

const shortLabel = (key, condition) => SKIN_TYPES[key] ?? SKIN_ISSUES[key] ?? condition.name;

// Langkah perawatan per kondisi. Lebih dari satu kondisi dipisah per tab
// (pola tablist WAI-ARIA: panah kiri/kanan, Home, End).
const Routines = ({ groups }) => {
  const [active, setActive] = useState(0);
  const tabRefs = useRef([]);

  const select = (index) => {
    const next = (index + groups.length) % groups.length;
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  const onKeyDown = (e) => {
    const keys = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: groups.length - 1 };
    if (e.key in keys) {
      e.preventDefault();
      select(keys[e.key]);
    }
  };

  const steps = (group) => (
    <ol className="routine-steps">
      {group.steps.map((step) => (
        <li key={step.step_number}>
          <span className="routine-number" aria-hidden="true">{step.step_number}</span>
          <div>
            <h3>{step.step_title}</h3>
            <p>{step.step_description}</p>
          </div>
        </li>
      ))}
    </ol>
  );

  if (groups.length === 1) return steps(groups[0]);

  return (
    <>
      <div className="routine-tabs" role="tablist" aria-label="Kondisi kulit">
        {groups.map((group, index) => (
          <button
            key={group.key}
            ref={(el) => (tabRefs.current[index] = el)}
            type="button"
            role="tab"
            id={`routine-tab-${group.key}`}
            aria-selected={index === active}
            aria-controls={`routine-panel-${group.key}`}
            tabIndex={index === active ? 0 : -1}
            className="routine-tab"
            onClick={() => setActive(index)}
            onKeyDown={onKeyDown}
          >
            {group.label}
          </button>
        ))}
      </div>
      {groups.map((group, index) => (
        <div
          key={group.key}
          role="tabpanel"
          id={`routine-panel-${group.key}`}
          aria-labelledby={`routine-tab-${group.key}`}
          hidden={index !== active}
          className="routine-panel"
        >
          {steps(group)}
        </div>
      ))}
    </>
  );
};

const Results = () => {
  const { scanId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stacked, setStacked] = useState(() => window.matchMedia(STACKED_QUERY).matches);
  const [showAcne, setShowAcne] = useState(true);
  const [activePhoto, setActivePhoto] = useState(0);

  // Maskot melirik ke foto: di kiri saat desktop, di atas saat HP
  useEffect(() => {
    const query = window.matchMedia(STACKED_QUERY);
    const update = () => setStacked(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    fetchResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanId]);

  const fetchResults = async () => {
    try {
      const { data: result } = await api.get(`/scans/${scanId}`);
      setData(result);
    } catch (err) {
      setError(err.response?.status === 404 ? 'not-found' : 'failed');
    } finally {
      setLoading(false);
    }
  };

  const retry = () => {
    setLoading(true);
    setError('');
    fetchResults();
  };

  if (loading) {
    return (
      <div className="results-page">
        <div className="results-loading" role="status">
          <div className="results-loading-photo" />
          <div className="results-loading-text">
            <div className="results-face">
              <FaceDots mood="busy" />
            </div>
            <p>Memuat hasil scan…</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    const notFound = error === 'not-found';
    return (
      <div className="results-page">
        <div className="results-message">
          <div className="results-face">
            <FaceDots mood="sad" />
          </div>
          <h1>{notFound ? 'Scan ini tidak ditemukan.' : 'Hasil scan belum bisa dimuat.'}</h1>
          <p>
            {notFound
              ? 'Mungkin scan sudah tidak ada atau bukan milik akunmu.'
              : 'Periksa koneksi lalu coba lagi.'}
          </p>
          <div className="results-actions">
            {notFound ? (
              <Link to="/user/history" className="btn-primary results-button">Lihat riwayat</Link>
            ) : (
              <button type="button" className="btn-primary results-button" onClick={retry}>
                Coba lagi
              </button>
            )}
            <Link to="/user/home" className="btn-secondary results-button">Kembali ke beranda</Link>
          </div>
        </div>
      </div>
    );
  }

  const { scan, conditions, recommendations, products } = data;
  const date = parseScanDate(scan.scan_date);
  const { type, issues, all } = orderConditions(conditions);
  // Tanda dan jumlah jerawat hanya tampil kalau Model B v2 juga menilai ada jerawat
  const acne = conditions.jerawat ? data.acne : null;
  // Foto depan lalu foto samping (opsional); acne foto samping juga hanya dipakai kalau ada jerawat
  const photos = [
    { key: 'depan', label: 'Depan', short: 'Depan', where: 'foto depan', path: scan.photo_path, acne },
    ...(data.side_photos ?? []).map((side) => ({
      key: side.side,
      label: SIDE_LABEL[side.side] ?? side.side,
      short: side.side === 'kiri' ? 'Kiri' : 'Kanan',
      where: (SIDE_LABEL[side.side] ?? side.side).toLowerCase(),
      path: side.photo_path,
      acne: acne && side.acne,
    })),
  ];
  const shown = photos[activePhoto] ?? photos[0];
  const acneSeverity = data.acne_severity ?? acne?.severity;
  const anyAcne = photos.some((photo) => photo.acne?.count > 0);
  const routineGroups = all
    .filter(([key]) => recommendations?.[key]?.length)
    .map(([key, condition]) => ({ key, label: shortLabel(key, condition), steps: recommendations[key] }));
  const typeTitle = type
    ? type[0] === 'jenis_belum_pasti'
      ? 'Jenis kulit belum pasti'
      : `Kulit ${SKIN_TYPES[type[0]].toLowerCase()}`
    : 'Hasil scan';

  return (
    <div className="results-page">
      <section className="results-summary">
        <div className="results-photo-frame">
          <AcnePhoto
            key={shown.key}
            src={fileUrl(shown.path)}
            alt={shown.key === 'depan' ? 'Foto wajah yang dianalisis' : `Foto wajah ${shown.label.toLowerCase()} yang dianalisis`}
            boxes={showAcne && shown.acne?.count > 0 ? shown.acne.boxes : null}
          />
          {photos.length > 1 && (
            <div className="results-thumbs" role="group" aria-label="Pilih foto">
              {photos.map((photo, i) => (
                <button
                  key={photo.key}
                  type="button"
                  className="results-thumb"
                  aria-pressed={photo === shown}
                  aria-label={`Foto ${photo.label.toLowerCase()}${photo.acne?.count > 0 ? `, ${photo.acne.count} jerawat` : ''}`}
                  onClick={() => setActivePhoto(i)}
                >
                  <img src={fileUrl(photo.path)} alt="" />
                  <span className="results-thumb-label">{photo.short}</span>
                  {photo.acne?.count > 0 && (
                    <span className="results-thumb-count">{photo.acne.count} jerawat</span>
                  )}
                </button>
              ))}
            </div>
          )}
          {anyAcne && (
            <button type="button" className="acne-toggle" onClick={() => setShowAcne(!showAcne)}>
              {showAcne ? 'Sembunyikan tanda jerawat' : 'Tampilkan tanda jerawat'}
            </button>
          )}
        </div>

        <div className="results-summary-text">
          <div className="results-face">
            <FaceDots mood="watching" lookDirection={stacked ? { x: 0, y: -1 } : { x: -1, y: 0.2 }} />
          </div>
          <time
            className="results-date"
            dateTime={date.toISOString()}
            title={date.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}
          >
            Scan {formatRelative(date)}
          </time>
          <h1>{typeTitle}</h1>
          {issues.length ? (
            <>
              <p className="results-lead">Yang perlu diperhatikan:</p>
              <ul className="results-issues">
                {issues.map(([key, condition]) => (
                  <li key={key}>{SKIN_ISSUES[key] ?? condition.name}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="results-lead">Tidak ada masalah kulit yang terdeteksi di foto ini.</p>
          )}
        </div>
      </section>

      <section className="results-section" aria-labelledby="results-conditions-title">
        <h2 id="results-conditions-title">Kondisi kulitmu</h2>
        <ul className="condition-list">
          {all.map(([key, condition]) => {
            const isType = key in SKIN_TYPES;
            return (
              <li key={key} className={`condition-card${isType ? '' : ' is-issue'}`}>
                <span className="condition-kind">{isType ? 'Jenis kulit' : 'Masalah kulit'}</span>
                <h3>{condition.name}</h3>
                <p>{condition.description}</p>
                {key === 'jerawat' && acne && (
                  <p className="condition-note">
                    {acneSentence(photos, acneSeverity)}
                    {SEE_DOCTOR.includes(acneSeverity) && ' Jumlahnya cukup banyak, sebaiknya periksakan ke dokter kulit.'}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Dibaca sebelum langkah perawatan dan produk */}
      <aside className="results-doctor" aria-labelledby="results-doctor-title">
        <h2 id="results-doctor-title">Ini perkiraan AI, bukan diagnosis dokter.</h2>
        <p>
          Kalau kulitmu meradang, terasa nyeri, atau tidak membaik setelah beberapa minggu
          perawatan, konsultasikan ke dokter kulit.
        </p>
      </aside>

      {routineGroups.length > 0 && (
        <section className="results-section" aria-labelledby="results-routine-title">
          <h2 id="results-routine-title">Yang harus kamu lakukan</h2>
          <p className="results-section-lead">
            Langkah perawatan untuk tiap kondisi, berurutan dari yang dipakai lebih dulu.
          </p>
          <Routines groups={routineGroups} />
        </section>
      )}

      {products?.length > 0 && (
        <section className="results-section results-products" aria-labelledby="results-products-title">
          <h2 id="results-products-title">Rekomendasi produk</h2>
          <p className="results-section-lead products-note">
            Dipilih dari bahan aktif yang cocok dengan hasil scanmu. Tetap cek komposisi lengkapnya
            dan coba di sebagian kecil kulit dulu sebelum dipakai rutin.
            {products.some((product) => !product.bpom_verified) &&
              ' Nomor BPOM bertanda "belum dicek" belum kami cocokkan di cekbpom.pom.go.id, jadi cek dulu sebelum membeli.'}
          </p>
          <ul className="product-list" tabIndex={0} aria-label="Daftar produk, bisa digeser">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        </section>
      )}

      <div className="results-actions results-footer-actions">
        <Link to="/user/camera" className="btn-primary results-button">Scan lagi</Link>
        <Link to="/user/history" className="btn-secondary results-button">Lihat riwayat</Link>
      </div>
    </div>
  );
};

export default Results;
