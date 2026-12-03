# WajahKu

Aplikasi web analisis kulit wajah. Pengguna mengisi kuesioner jenis kulit, memotret atau mengunggah foto wajah, lalu mendapat hasil analisis masalah kulit, langkah perawatan, dan rekomendasi produk skincare yang terdaftar di BPOM.

Aplikasi: **https://wajahku.iet-polinela.my.id**

## Fitur

- **Kuesioner jenis kulit**: berminyak, kering, kombinasi, atau normal.
- **Scan wajah** lewat kamera atau unggah foto (JPG/PNG, maksimal 5 MB). Foto tanpa wajah atau file rusak ditolak.
- **Analisis 7 masalah kulit**: jerawat, komedo, pori besar, kerutan, kemerahan, flek, dan kantung mata. Letak jerawat ditandai di foto beserta tingkat keparahannya.
- **Rekomendasi**: langkah perawatan per kondisi, dan produk yang dipilih berdasarkan bahan aktifnya, dengan alasan yang ditampilkan di kartu produk.
- **Riwayat scan** untuk setiap pengguna.
- **Admin**: dashboard dan kelola produk.

## Teknologi

| Bagian | Teknologi |
|---|---|
| Backend | Flask, Flask-JWT-Extended, gunicorn |
| Database | PostgreSQL (psycopg 3) |
| Frontend | React + Vite |
| Model AI | ONNX Runtime di CPU (server tidak butuh PyTorch), deteksi wajah OpenCV |

Model yang dipakai aplikasi ada di `models/`:
- `skin_issue_v2.onnx`: klasifikasi 7 masalah kulit, fine-tuning EfficientNet-B0.
- `acne_yolo.onnx`: deteksi letak jerawat, YOLO.

Script training ada di `ml/`.

## Struktur folder

```
app.py, config.py   titik masuk Flask dan konfigurasi (env)
routes/             endpoint API: auth, scan, products, admin
services/           model AI, deteksi wajah, pemetaan bahan aktif, rekomendasi produk
database/           schema.sql, seed_data.sql, produk_tambahan.sql, koneksi PostgreSQL
frontend/           aplikasi React (Vite)
models/             model ONNX untuk server
ml/                 training model dan pengolahan data produk (ml/data/)
tests/              test backend, model, dan data produk
USERMANUAL/         user manual dan daftar akun tester
docs/               PRD dan arsitektur sistem
```

## Menjalankan di komputer sendiri

Kebutuhan: Python 3.12+, Node.js 20.19+, dan PostgreSQL.

1. **Database.** Buat database kosong (`createdb wajahku`), atau pakai database cloud gratis (Neon/Supabase). Tabel, produk, dan akun uji dibuat otomatis saat backend start.
2. **Backend** (port 5000):
   ```bash
   pip install -r requirements.txt
   export DATABASE_URL="postgresql://user:password@localhost:5432/wajahku"   # PowerShell: $env:DATABASE_URL = "..."
   python app.py
   ```
   Tanpa `DATABASE_URL`, backend memakai `postgresql://postgres:postgres@localhost:5432/wajahku`.
3. **Frontend** (port 5173, permintaan `/api` diteruskan ke backend):
   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

Akun uji (hanya dibuat di mode development): `user@test.com` / `user123` dan `admin@test.com` / `12345678`.

## Test

```bash
python -m pytest
```

Test membuat schema sementara di database `DATABASE_URL` lalu menghapusnya. Pakai `TEST_DATABASE_URL` untuk memakai database lain.

## Data produk

Produk tambahan dikurasi tim ML dari situs resmi merek, lalu disaring oleh `ml/produk_skincare.py`: hanya skincare wajah, nomor notifikasi BPOM valid, dan bahan aktif terisi. Hasilnya `ml/data/produk_tambahan.sql`, yang disalin ke `database/produk_tambahan.sql` dan dimasukkan otomatis saat server start tanpa dobel. Panduan ada di `ml/data/README.md`.

## Deploy

Server berjalan dengan gunicorn di belakang nginx, dalam mode production. Environment yang wajib diisi:

| Variabel | Isi |
|---|---|
| `APP_ENV` | `production` (debug mati, akun uji tidak dibuat) |
| `DATABASE_URL` | koneksi PostgreSQL |
| `SECRET_KEY`, `JWT_SECRET_KEY` | kunci acak, misalnya dari `python3 -c "import secrets; print(secrets.token_hex(32))"` |

Memperbarui server:

```bash
git pull origin main
venv/bin/pip install -r requirements.txt
cd frontend && npm ci && npm run build && cd ..
sudo systemctl restart wajahku
```

nginx melayani `frontend/dist` dan meneruskan `/api` serta `/static` ke gunicorn. Batas upload nginx (`client_max_body_size`) harus di atas 5 MB.

## Dokumen

- User manual: [`USERMANUAL/USERMANUAL_WajahKu.pdf`](USERMANUAL/USERMANUAL_WajahKu.pdf)
- Akun tester: [`USERMANUAL/AKUN_TESTER_WajahKu.pdf`](USERMANUAL/AKUN_TESTER_WajahKu.pdf)
- Kebutuhan produk: [`docs/WajahKu_PRD.md`](docs/WajahKu_PRD.md)
