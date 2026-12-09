import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import FaceDots from '../../components/common/FaceDots';
import './Camera.css';

// Kuesioner jenis kulit. Urutan pertanyaan dan pilihan harus sama dengan QUIZ di services/classifier.py.
const QUIZ = [
  ['Sekitar 2 jam setelah cuci muka, tanpa memakai apa pun, wajahmu terasa...',
    ['Kencang atau kering', 'Nyaman, tidak berminyak dan tidak kering', 'Berminyak di dahi dan hidung saja', 'Berminyak di seluruh wajah']],
  ['Menjelang siang, wajahmu tampak mengilap di...',
    ['Hampir tidak mengilap', 'Dahi dan hidung', 'Seluruh wajah']],
  ['Seberapa sering kulitmu mengelupas atau terasa kasar?',
    ['Sering, di banyak area', 'Kadang, terutama di pipi', 'Hampir tidak pernah']],
  ['Pori-pori di wajahmu...',
    ['Hampir tidak terlihat', 'Terlihat jelas di hidung dan dahi', 'Terlihat jelas, juga di pipi']],
];
const QUIZ_KEY = 'skin-quiz';

// Jawaban disimpan di perangkat supaya tidak perlu diisi ulang tiap analisis.
const readQuiz = () => {
  try {
    const answers = JSON.parse(localStorage.getItem(QUIZ_KEY));
    return Array.isArray(answers) && answers.length === QUIZ.length ? answers : null;
  } catch {
    return null;
  }
};

const STACKED_QUERY = '(max-width: 640px)';

// Arah lirikan maskot ke tombol yang sedang disorot. Di HP maskot ada di atas tombol.
const LOOK = {
  camera: { wide: { x: -1, y: 0.1 }, stacked: { x: -0.3, y: 1 } },
  upload: { wide: { x: -1, y: 0.6 }, stacked: { x: -0.3, y: 1 } },
};

// Urutan langkah foto. field = nama field multipart di POST /api/upload (routes/scan.py).
const STEPS = [
  { key: 'depan', field: 'photo', label: 'Depan' },
  { key: 'kanan', field: 'photo_right', label: 'Samping kanan' },
  { key: 'kiri', field: 'photo_left', label: 'Samping kiri' },
];
const EMPTY_PHOTOS = { depan: null, kanan: null, kiri: null };
const sideHint = (side) =>
  `Putar kepala ke ${side} sekitar 45 sampai 90 derajat. Foto dari dekat sampai pipi memenuhi layar, di tempat terang.`;
// Maskot ikut "menoleh" di langkah samping
const TURN = { kanan: { x: -1, y: 0.1 }, kiri: { x: 1, y: 0.1 } };

// Server toh mengecilkan ke 1200 px; kirim maksimal 1600 px supaya total tetap di bawah 16 MB
const MAX_SIDE = 1600;
const shrink = async (file) => {
  const bitmap = await createImageBitmap(file);
  const scale = MAX_SIDE / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
};

// Penanda langkah: Depan, Samping kanan, Samping kiri
const StepTrack = ({ step, photos }) => (
  <ol className="step-track" aria-label="Langkah foto">
    {STEPS.map(({ key, label }, i) => (
      <li
        key={key}
        className={`step-track-item${i === step ? ' is-current' : ''}${photos[key] ? ' is-done' : ''}`}
        aria-current={i === step ? 'step' : undefined}
      >
        <span className="step-track-dot" aria-hidden="true">{photos[key] ? '✓' : i + 1}</span>
        <span>
          {label}
          {i > 0 && <span className="step-track-optional"> · opsional</span>}
        </span>
      </li>
    ))}
  </ol>
);

const Camera = () => {
  const [quiz, setQuiz] = useState(readQuiz);
  const [mode, setMode] = useState(() => (readQuiz() ? 'choose' : 'quiz')); // 'quiz', 'choose', 'webcam', 'preview'
  const [photos, setPhotos] = useState(EMPTY_PHOTOS); // { file, url } per langkah, null = belum / dilewati
  const [step, setStep] = useState(0);
  const [retake, setRetake] = useState(false); // sedang mengulang satu foto dari pratinjau
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorCount, setErrorCount] = useState(0);
  const [facingMode, setFacingMode] = useState('user'); // 'user' (depan) atau 'environment' (belakang)
  const [hovered, setHovered] = useState(null);
  const [stacked, setStacked] = useState(() => window.matchMedia(STACKED_QUERY).matches);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const streamRef = useRef(null);
  const cameraRequest = useRef(0); // naik tiap kamera dimatikan; stream yang datang terlambat langsung dimatikan
  const navigate = useNavigate();

  useEffect(() => {
    const query = window.matchMedia(STACKED_QUERY);
    const update = () => setStacked(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const showError = (message) => {
    setError(message);
    setErrorCount((n) => n + 1);
  };

  // Matikan stream kamera ketika unmount atau ganti mode
  const stopCameraStream = () => {
    cameraRequest.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  // Lepas object URL pratinjau saat halaman ditinggal
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => Object.values(photosRef.current).forEach((p) => p && URL.revokeObjectURL(p.url)), []);

  const current = STEPS[step];

  // Ke langkah berikutnya, atau ke pratinjau kalau sudah langkah terakhir / sedang mengulang satu foto
  const advance = () => {
    setError('');
    setHovered(null);
    if (retake || step === STEPS.length - 1) {
      stopCameraStream();
      setRetake(false);
      setMode('preview');
      return;
    }
    setStep(step + 1);
    // Kamera tetap menyala supaya pengguna tinggal menoleh lalu memotret lagi
    if (mode !== 'webcam') setMode('choose');
  };

  const savePhoto = (key, file) => {
    setPhotos((prev) => {
      if (prev[key]) URL.revokeObjectURL(prev[key].url);
      return { ...prev, [key]: file && { file, url: URL.createObjectURL(file) } };
    });
  };

  const keepPhoto = (file) => {
    savePhoto(current.key, file);
    advance();
  };

  const retakePhoto = (index) => {
    setStep(index);
    setRetake(true);
    setError('');
    setMode('choose');
  };

  const cancelCamera = () => {
    stopCameraStream();
    setError('');
    if (retake) {
      setRetake(false);
      setMode('preview');
    } else {
      setMode('choose');
    }
  };

  // Jalankan webcam
  const startCamera = async (facing = facingMode) => {
    stopCameraStream();
    const request = cameraRequest.current;
    setError('');
    setHovered(null);
    setMode('webcam');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: facing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (request !== cameraRequest.current) {
        // Sudah ada permintaan kamera yang lebih baru (tombol ditekan cepat) atau halaman ditinggal
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      if (request !== cameraRequest.current) return;
      console.error('Kamera Error:', err);
      showError('Kamera tidak bisa dibuka. Izinkan akses kamera di browser, atau unggah foto saja.');
      setMode('choose');
    }
  };

  // Ganti kamera depan / belakang
  const toggleFacingMode = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  // Tangkap gambar dari video feed
  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    // Jika kamera depan, mirrorkan canvas agar sesuai preview
    if (facingMode === 'user') {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          showError('Foto dari kamera gagal diambil. Coba sekali lagi.');
          return;
        }
        keepPhoto(new File([blob], `scan-${current.key}-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9
    );
  };

  // Handle upload dari file lokal
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    // Kosongkan supaya memilih file yang sama lagi tetap memicu onChange
    e.target.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      showError('Formatnya belum didukung. Pakai foto JPG atau PNG.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showError('Ukuran foto lebih dari 5MB. Pilih foto yang lebih kecil.');
      return;
    }

    keepPhoto(file);
  };

  // Kirim ke backend
  const handleUpload = async () => {
    if (!photos.depan) return;

    setLoading(true);
    setError('');

    try {
      const formData = new FormData();
      for (const { key, field } of STEPS) {
        if (photos[key]) formData.append(field, await shrink(photos[key].file));
      }
      if (quiz) formData.append('skin_quiz', JSON.stringify(quiz));

      const { data } = await api.post('/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      navigate(`/user/results/${data.scan_id}`);
    } catch (err) {
      // Pesan dari backend sudah spesifik, misalnya "Wajah tidak terdeteksi..."
      showError(err.response?.data?.error || 'Server lagi tidak bisa dihubungi. Coba sebentar lagi.');
      setLoading(false);
    }
  };

  const submitQuiz = (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const answers = QUIZ.map((_, i) => Number(form.get(`q${i}`)));
    setQuiz(answers);
    try {
      localStorage.setItem(QUIZ_KEY, JSON.stringify(answers));
    } catch {
      // Tanpa storage: jawaban tetap dipakai untuk analisis ini
    }
    window.scrollTo(0, 0);
    setMode('choose');
  };

  // Reset pilihan
  const resetAll = () => {
    stopCameraStream();
    Object.values(photos).forEach((p) => p && URL.revokeObjectURL(p.url));
    setPhotos(EMPTY_PHOTOS);
    setStep(0);
    setRetake(false);
    setError('');
    setMode('choose');
  };

  const hoverProps = (name) => ({
    onMouseEnter: () => setHovered(name),
    onMouseLeave: () => setHovered(null),
    onFocus: () => setHovered(name),
    onBlur: () => setHovered(null),
  });

  let mood = 'idle';
  if (loading) mood = 'busy';
  else if (error) mood = 'sad';
  else if (hovered) mood = 'watching';

  const lookDirection = hovered
    ? LOOK[hovered][stacked ? 'stacked' : 'wide']
    : step > 0 && mode === 'choose'
      ? TURN[current.key]
      : { x: stacked ? 0 : -1, y: stacked ? 1 : 0.3 };
  const sideCount = Number(!!photos.kanan) + Number(!!photos.kiri);

  const errorMessage = (
    <p className="camera-error" aria-live="polite">
      {error}
    </p>
  );

  return (
    <div className="camera-page">
      {/* MODE 0: KUESIONER JENIS KULIT (sekali, lalu disimpan di perangkat) */}
      {mode === 'quiz' && (
        <section className="camera-choose">
          <div className="camera-copy">
            <h1>Kenali jenis kulitmu.</h1>
            <p className="camera-lead">
              Empat pertanyaan singkat. Rasa berminyak atau kering lebih mudah kamu rasakan sendiri
              daripada dibaca dari foto.
            </p>

            <form className="skin-quiz" onSubmit={submitQuiz}>
              {QUIZ.map(([question, options], i) => (
                <fieldset key={question} className="quiz-question">
                  <legend>{question}</legend>
                  {options.map((label, j) => (
                    <label key={label} className="quiz-option">
                      <input type="radio" name={`q${i}`} value={j} required defaultChecked={quiz?.[i] === j} />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
              <button type="submit" className="btn-primary camera-option">
                Lanjut ke foto
              </button>
            </form>
          </div>

          <div className="camera-stage">
            <div className="camera-face">
              <FaceDots mood={mood} shakeKey={errorCount} lookDirection={lookDirection} />
            </div>
          </div>

          <p className="camera-tips">
            Jawabanmu disimpan di perangkat ini, jadi analisis berikutnya tidak perlu mengisi ulang.
          </p>
        </section>
      )}

      {/* MODE 1: PILIH CARA */}
      {mode === 'choose' && (
        <section className="camera-choose">
          <div className="camera-copy">
            {(step > 0 || retake) && <StepTrack step={step} photos={photos} />}
            {step === 0 ? (
              <>
                <h1>{retake ? 'Ulangi foto depan.' : 'Ambil foto wajahmu.'}</h1>
                <p className="camera-lead">
                  Mulai dari foto depan. Setelah itu kamu bisa menambah foto samping kanan dan kiri
                  supaya jerawat di pipi ikut terbaca.
                </p>
              </>
            ) : (
              <>
                <h1>{retake ? `Ulangi ${current.label.toLowerCase()}.` : step === 1 ? 'Sekarang samping kanan.' : 'Terakhir, samping kiri.'}</h1>
                <p className="camera-lead">{sideHint(current.key)}</p>
                <p className="camera-hint">
                  Langkah ini opsional. Foto samping membuat pipi dan pelipis terlihat penuh, jadi lebih
                  banyak jerawat yang terdeteksi.
                </p>
              </>
            )}

            <div className="camera-options">
              <button
                type="button"
                className="btn-primary camera-option"
                onClick={() => startCamera('user')}
                {...hoverProps('camera')}
              >
                Buka kamera
              </button>
              <button
                type="button"
                className="btn-secondary camera-option"
                onClick={() => fileInputRef.current?.click()}
                {...hoverProps('upload')}
              >
                Unggah foto
              </button>
              {step > 0 && (
                <button type="button" className="camera-skip" onClick={retake ? cancelCamera : advance}>
                  {retake ? 'Kembali ke pratinjau' : 'Lewati'}
                </button>
              )}
              {step === 0 && retake && (
                <button type="button" className="camera-skip" onClick={cancelCamera}>
                  Kembali ke pratinjau
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png"
                onChange={handleFileSelect}
                className="camera-file-input"
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>
            <p className="camera-hint">JPG atau PNG, maksimal 5MB.</p>
            {quiz && step === 0 && !retake && (
              <p className="camera-hint">
                Jenis kulit diambil dari jawaban kuesionermu.{' '}
                <button type="button" className="quiz-change" onClick={() => setMode('quiz')}>
                  Ubah jawaban
                </button>
              </p>
            )}

            {errorMessage}
          </div>

          <div className="camera-stage">
            <div className="camera-face">
              <FaceDots mood={mood} shakeKey={errorCount} lookDirection={lookDirection} />
            </div>
          </div>

          <p className="camera-tips">
            {step === 0
              ? 'Biar hasilnya akurat: pakai cahaya alami yang merata, lepas makeup dan filter, lalu hadapkan seluruh wajah ke kamera.'
              : 'Wajah samping baru terdeteksi kalau lebarnya minimal sepertiga lebar foto. Dekatkan kamera ke pipi.'}
          </p>
        </section>
      )}

      {/* MODE 2: KAMERA LANGSUNG */}
      {mode === 'webcam' && (
        <section className="camera-live" aria-label="Kamera">
          <div className="video-frame">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={facingMode === 'user' ? 'mirror' : ''}
              aria-label="Tampilan kamera"
            />
            <p className="video-step" aria-live="polite">
              {current.label} · {step + 1}/{STEPS.length}
            </p>
            {/* Panduan posisi wajah: oval dari titik, seperti maskot. Di samping lebih besar: pipi harus memenuhi layar */}
            <svg className="face-guide" viewBox="0 0 100 100" aria-hidden="true">
              {step === 0 ? <ellipse cx="50" cy="47" rx="29" ry="39" /> : <ellipse cx="50" cy="50" rx="40" ry="44" />}
            </svg>
            <p className="video-hint">
              {step === 0 ? 'Posisikan wajah di dalam oval' : `Toleh ke ${current.key}, pipi memenuhi oval`}
            </p>
            <canvas ref={canvasRef} hidden />
          </div>

          <div className="live-controls">
            <button type="button" onClick={cancelCamera} className="btn-secondary live-side">
              Batal
            </button>
            <button type="button" onClick={capturePhoto} className="btn-capture" aria-label="Ambil foto">
              <span className="capture-dot" />
            </button>
            <button type="button" onClick={toggleFacingMode} className="btn-secondary live-side">
              Ganti kamera
            </button>
          </div>

          {step > 0 && (
            <>
              <p className="live-instruction">{sideHint(current.key)}</p>
              {!retake && (
                <button type="button" className="camera-skip" onClick={advance}>
                  Lewati {current.label.toLowerCase()}
                </button>
              )}
            </>
          )}

          {errorMessage}
        </section>
      )}

      {/* MODE 3: PRATINJAU: tiga foto, masing-masing bisa diulang */}
      {mode === 'preview' && photos.depan && (
        <section className="camera-preview">
          <ul className="preview-shots" aria-label="Foto yang akan dianalisis">
            {STEPS.map(({ key, label }, i) => {
              const photo = photos[key];
              return (
                <li key={key} className={`preview-shot preview-shot-${key}${photo ? '' : ' is-empty'}`}>
                  {photo ? (
                    <img src={photo.url} alt={`Pratinjau foto ${label.toLowerCase()}`} />
                  ) : (
                    <span className="preview-shot-empty">Dilewati</span>
                  )}
                  <div className="preview-shot-bar">
                    <span className="preview-shot-label">{label}</span>
                    <span className="preview-shot-actions">
                      <button type="button" disabled={loading} onClick={() => retakePhoto(i)}>
                        {photo ? 'Ulang' : 'Tambah'}
                      </button>
                      {photo && i > 0 && (
                        <button type="button" disabled={loading} onClick={() => savePhoto(key, null)} aria-label={`Hapus foto ${label.toLowerCase()}`}>
                          Hapus
                        </button>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="preview-side">
            <div className="preview-face">
              <FaceDots mood={mood} shakeKey={errorCount} lookDirection={{ x: stacked ? 0 : -1, y: 0.4 }} />
            </div>

            {loading ? (
              <div className="preview-status" role="status">
                <h1>Menganalisis {sideCount ? `${sideCount + 1} foto` : 'fotomu'}…</h1>
                <p>Biasanya hanya beberapa detik. Jangan tutup halaman ini.</p>
              </div>
            ) : (
              <div className="preview-status">
                <h1>Sudah pas?</h1>
                <p>
                  {sideCount === 2
                    ? 'Tiga foto siap. Pastikan semuanya terang, tidak buram, dan wajah terlihat jelas.'
                    : sideCount === 1
                      ? 'Satu foto samping dilewati. Hasil tetap jalan, tapi jerawat di pipi sisi itu bisa terlewat.'
                      : 'Hanya foto depan. Hasil tetap jalan; tambah foto samping kalau ingin jerawat di pipi lebih terbaca.'}
                </p>
              </div>
            )}

            <div className="preview-actions">
              <button
                type="button"
                onClick={handleUpload}
                disabled={loading}
                className="btn-primary camera-option"
              >
                {loading ? 'Menganalisis…' : sideCount ? `Analisis ${sideCount + 1} foto` : 'Analisis foto'}
              </button>
              <button type="button" onClick={resetAll} disabled={loading} className="btn-secondary camera-option">
                Mulai dari awal
              </button>
            </div>

            {errorMessage}
            {/* Pesan gelap/buram dari server tidak menyebut foto mana */}
            {error && sideCount > 0 && (
              <p className="camera-hint">Periksa semua fotomu, lalu ulangi yang gelap, buram, atau terlalu jauh.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default Camera;
