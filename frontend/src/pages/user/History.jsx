import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api, { fileUrl } from '../../services/api';
import FaceDots from '../../components/common/FaceDots';
import Modal from '../../components/common/Modal';
import { SKIN_ISSUES, SKIN_TYPES, formatRelative, parseScanDate } from '../../constants/skin';
import './History.css';

// Backend membatasi riwayat ke 50 scan terbaru (LIMIT 50 di routes/scan.py)
const HISTORY_LIMIT = 50;
const MAX_ISSUES = 3;

const summarize = (scan) => {
  const keys = scan.conditions_detected;
  const scores = scan.confidence_scores;
  const typeKey = keys.find((key) => key in SKIN_TYPES);
  const issues = keys
    .filter((key) => key in SKIN_ISSUES)
    .sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0))
    .map((key) => SKIN_ISSUES[key]);
  let skinType = 'Jenis kulit tidak tercatat';
  if (typeKey === 'jenis_belum_pasti') skinType = 'Jenis kulit belum pasti';
  else if (typeKey) skinType = `Kulit ${SKIN_TYPES[typeKey].toLowerCase()}`;
  return { skinType, issues };
};

const listFormat = new Intl.ListFormat('id');
const issueKeys = (scan) => scan.conditions_detected.filter((key) => key in SKIN_ISSUES);
const issueList = (keys) => (keys.length ? listFormat.format(keys.map((key) => SKIN_ISSUES[key])) : 'Tidak ada');

// Urutkan dua scan menurut tanggal, lalu bandingkan masalah kulitnya
const compareScans = (a, b) => {
  const [older, newer] = parseScanDate(a.scan_date) <= parseScanDate(b.scan_date) ? [a, b] : [b, a];
  const before = issueKeys(older);
  const after = issueKeys(newer);
  return {
    older,
    newer,
    gone: before.filter((key) => !after.includes(key)),
    added: after.filter((key) => !before.includes(key)),
    kept: after.filter((key) => before.includes(key)),
  };
};

const CompareDialog = ({ scans, onClose }) => {
  const { older, newer, gone, added, kept } = compareScans(...scans);
  return (
    <Modal title="Bandingkan scan" onClose={onClose}>
      <div className="history-compare-photos">
        {[older, newer].map((scan, index) => {
          const date = parseScanDate(scan.scan_date);
          const fullDate = date.toLocaleDateString('id-ID', { dateStyle: 'long' });
          return (
            <figure key={scan.id}>
              <img className="history-compare-photo" src={fileUrl(scan.photo_path)} alt={`Foto scan ${fullDate}`} />
              <figcaption>
                <span className="history-date">{index ? 'Sesudah' : 'Sebelum'} · {fullDate}</span>
                <strong>{summarize(scan).skinType}</strong>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <dl className="history-compare-diff">
        <div className="is-gone">
          <dt>Tidak terdeteksi lagi</dt>
          <dd>{issueList(gone)}</dd>
        </div>
        <div className="is-added">
          <dt>Baru terdeteksi</dt>
          <dd>{issueList(added)}</dd>
        </div>
        <div>
          <dt>Masih terdeteksi</dt>
          <dd>{issueList(kept)}</dd>
        </div>
      </dl>
      <p className="history-compare-note">
        Hasil AI adalah perkiraan. Cahaya, jarak, dan sudut foto yang berbeda bisa mengubah hasil, jadi foto
        di tempat dan cahaya yang sama supaya perbandingannya adil.
      </p>
    </Modal>
  );
};

// Riwayat sudah urut terbaru dulu dari backend; dikelompokkan per bulan
const groupByMonth = (scans) => {
  const groups = [];
  for (const scan of scans) {
    const date = parseScanDate(scan.scan_date);
    const label = date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push({ scan, date });
    else groups.push({ label, items: [{ scan, date }] });
  }
  return groups;
};

// Mode bandingkan: baris jadi label dengan checkbox, bukan tautan ke hasil
const ScanRow = ({ scan, date, select }) => {
  const { skinType, issues } = summarize(scan);
  const fullDate = date.toLocaleDateString('id-ID', { dateStyle: 'long' });
  const extra = issues.length - MAX_ISSUES;
  const Row = select ? 'label' : Link;
  const rowProps = select
    ? { className: `history-row${select.checked ? ' is-selected' : ''}` }
    : { to: `/user/results/${scan.id}`, className: 'history-row' };

  return (
    <li>
      <Row {...rowProps}>
        <img
          className="history-thumb"
          src={fileUrl(scan.photo_path)}
          alt={`Foto scan ${fullDate}`}
          loading="lazy"
        />
        <div className="history-row-text">
          <time dateTime={date.toISOString()} title={fullDate} className="history-date">
            {formatRelative(date)}
          </time>
          <p className="history-type">{skinType}</p>
          {issues.length ? (
            <ul className="history-issues">
              {issues.slice(0, MAX_ISSUES).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
              {extra > 0 && <li className="history-more">+{extra} lainnya</li>}
            </ul>
          ) : (
            <p className="history-none">Tidak ada masalah kulit terdeteksi</p>
          )}
        </div>
        {select ? (
          <input
            type="checkbox"
            className="history-check"
            checked={select.checked}
            disabled={select.disabled}
            onChange={() => select.onToggle(scan.id)}
          />
        ) : (
          <span className="history-open" aria-hidden="true">Lihat hasil</span>
        )}
      </Row>
    </li>
  );
};

const History = () => {
  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [selected, setSelected] = useState([]);
  const [showCompare, setShowCompare] = useState(false);

  const fetchHistory = useCallback(async () => {
    try {
      const { data } = await api.get('/history');
      setScans(data);
    } catch (err) {
      console.error('Error fetching history:', err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const retry = () => {
    setLoading(true);
    setError(false);
    fetchHistory();
  };

  const toggleSelect = (id) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const stopComparing = () => {
    setComparing(false);
    setSelected([]);
  };

  const total = scans.length;
  const countText = total >= HISTORY_LIMIT ? `${HISTORY_LIMIT} scan terbaru` : `${total} scan`;

  return (
    <div className="history-page">
      <header className="history-header">
        <div>
          <h1>Riwayat scan</h1>
          {!loading && !error && total > 0 && <p className="history-count">{countText}</p>}
        </div>
        <div className="history-header-actions">
          {!loading && !error && total >= 2 && !comparing && (
            <button type="button" className="btn-secondary history-button" onClick={() => setComparing(true)}>
              Bandingkan scan
            </button>
          )}
          <Link to="/user/camera" className="btn-primary history-button">Scan baru</Link>
        </div>
      </header>

      {comparing && (
        <div className="history-compare-bar">
          <p role="status">
            {selected.length < 2 ? `Pilih ${2 - selected.length} scan lagi untuk dibandingkan.` : 'Dua scan dipilih.'}
          </p>
          <button
            type="button"
            className="btn-primary history-button"
            disabled={selected.length < 2}
            onClick={() => setShowCompare(true)}
          >
            Bandingkan
          </button>
          <button type="button" className="btn-secondary history-button" onClick={stopComparing}>
            Batal
          </button>
        </div>
      )}

      <div aria-live="polite">
        {loading && (
          <div className="history-loading" role="status">
            <span className="history-sr-only">Memuat riwayat scan…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="history-placeholder" />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="history-message">
            <div className="history-face">
              <FaceDots mood="sad" />
            </div>
            <p>Riwayat scan belum bisa dimuat. Periksa koneksi lalu coba lagi.</p>
            <button type="button" className="btn-secondary history-button" onClick={retry}>
              Coba lagi
            </button>
          </div>
        )}

        {!loading && !error && total === 0 && (
          <div className="history-message">
            <div className="history-face">
              <FaceDots mood="idle" />
            </div>
            <p>Belum ada scan. Hasil pertamamu muncul di sini.</p>
          </div>
        )}

        {!loading && !error && total > 0 && (
          <div className="history-groups">
            {groupByMonth(scans).map((group, index) => (
              <section key={group.label} aria-labelledby={`history-month-${index}`}>
                <h2 id={`history-month-${index}`} className="history-month">{group.label}</h2>
                <ul className="history-list">
                  {group.items.map(({ scan, date }) => (
                    <ScanRow
                      key={scan.id}
                      scan={scan}
                      date={date}
                      select={
                        comparing && {
                          checked: selected.includes(scan.id),
                          disabled: selected.length === 2 && !selected.includes(scan.id),
                          onToggle: toggleSelect,
                        }
                      }
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      {showCompare && (
        <CompareDialog
          scans={selected.map((id) => scans.find((scan) => scan.id === id))}
          onClose={() => setShowCompare(false)}
        />
      )}
    </div>
  );
};

export default History;
