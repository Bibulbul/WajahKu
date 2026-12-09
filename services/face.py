import cv2
import numpy as np
from PIL import Image

FACE_MARGIN = 0.1  # tambahan di tiap sisi kotak wajah, proporsi lebar wajah
_face = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')


def face_box(img):
    """Kotak (x0, y0, x1, y1) wajah terbesar di foto PIL, sudah ditambah margin.
    ponytail: Haar cascade hanya mengenali wajah menghadap depan; ganti detektor bila banyak penolakan."""
    faces = _face.detectMultiScale(np.asarray(img.convert('L')), 1.1, 5, minSize=(80, 80))
    if not len(faces):
        raise ValueError('Wajah tidak terdeteksi. Pastikan wajah menghadap kamera dan pencahayaan cukup.')
    x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
    m = int(w * FACE_MARGIN)
    return max(x - m, 0), max(y - m, 0), min(x + w + m, img.width), min(y + h + m, img.height)


# Batas dipilih 9 Des dari foto unggahan dan foto test dataset, dibanding versi yang digelapkan/diburamkan:
# foto unggahan asli terang >= 95 dan tajam >= 79 (persentil 5); versi rusak sebagian besar di bawah batas ini.
MIN_BRIGHTNESS, MIN_SHARPNESS = 60, 30


def check_quality(face):
    """ValueError bila wajah (hasil crop_face) terlalu gelap atau buram: model dilatih dengan foto terang dan tajam.
    Tajam = varian Laplacian setelah wajah diubah ke 256x256, jadi tidak bergantung pada resolusi foto."""
    g = np.asarray(face.convert('L').resize((256, 256), Image.BILINEAR), dtype=np.float32)
    if g.mean() < MIN_BRIGHTNESS:
        raise ValueError('Foto terlalu gelap. Cari tempat yang lebih terang, misalnya menghadap jendela, lalu foto ulang.')
    if cv2.Laplacian(g, cv2.CV_32F).var() < MIN_SHARPNESS:
        raise ValueError('Foto kurang tajam. Bersihkan lensa kamera dan tahan HP tetap diam, lalu foto ulang.')
    return face


def crop_face(img):
    """Crop foto PIL ke wajah terbesar. Dipakai aplikasi dan training supaya input model sama."""
    return img.crop(face_box(img))


_profile = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_profileface.xml')


def side_box(img):
    """Kotak (x0, y0, x1, y1) wajah samping terbesar dan arah hadapnya: False = ke kiri foto, True = ke kanan,
    None = siluet tidak ditemukan, seluruh foto dipakai. Detektor OpenCV hanya mengenali wajah yang menghadap ke kiri
    foto, jadi versi cerminnya ikut dicek. Wajah minimal 30% lebar foto: foto samping diambil dari dekat.
    Foto samping tidak ditolak di sini: detektor siluet gagal di close-up (dahi/dagu terpotong) dan cek warna kulit
    gagal di cahaya kebiruan (9 Des: 20% variasi foto wajah ditolak, kaos putih/kayu tetap lolos). Foto depan sudah
    wajib lolos deteksi wajah; penjaga foto samping hanya check_quality.
    ponytail: foto samping yang bukan wajah tetap dianalisis (hasil sisi itu ngawur); detektor landmark bila perlu."""
    s = 400 / img.width
    g = cv2.resize(np.asarray(img.convert('L')), None, fx=s, fy=s)
    found = []
    for flip in (False, True):
        for x, y, w, h in _profile.detectMultiScale(np.ascontiguousarray(g[:, ::-1]) if flip else g, 1.05, 3, minSize=(120, 120)):
            x0 = g.shape[1] - x - w if flip else x
            found.append((w * h, flip, (round(x0 / s), round(y / s), round((x0 + w) / s), round((y + h) / s))))
    if not found:
        return (0, 0, img.width, img.height), None
    _, flip, box = max(found)
    return box, flip


# Area pipi di kotak wajah samping yang menghadap ke kiri foto (dicerminkan bila menghadap ke kanan):
# di bawah mata sampai sejajar sudut bibir, di depan telinga. Dikira-kira dari 2 foto contoh (9 Des).
SIDE_CHEEK = (.35, .45, .8, .85)
CLOSE_CHEEK = (.2, .2, .8, .8)  # tanpa siluet: arah hadap tidak diketahui, ambil bagian tengah foto


def side_cheek(img):
    """(crop wajah samping, crop pipi) dari foto samping PIL."""
    box, flip = side_box(img)
    face = img.crop(box)
    a, b, c, d = CLOSE_CHEEK if flip is None else SIDE_CHEEK
    if flip:
        a, c = 1 - c, 1 - a
    W, H = face.size
    return face, face.crop((int(a * W), int(b * H), int(c * W), int(d * H)))


# Area wajah (proporsi kotak hasil crop_face): dahi, hidung, pipi kiri, pipi kanan, dagu.
# Model masalah kulit dilatih dengan foto close-up, jadi wajah dinilai per area lalu digabung.
REGIONS = [(.2, .05, .8, .3), (.35, .35, .65, .65), (.08, .45, .42, .8), (.58, .45, .92, .8), (.3, .78, .7, 1)]

# Model B v2: ditambah area bawah mata (kantung mata), pipi digeser sedikit ke bawah.
REGIONS_V2 = [(.2, .05, .8, .3), (.12, .38, .45, .58), (.55, .38, .88, .58), (.35, .35, .65, .65),
              (.08, .5, .42, .85), (.58, .5, .92, .85), (.3, .78, .7, 1)]
REGION_NAMES_V2 = ['dahi', 'bawah mata kiri', 'bawah mata kanan', 'hidung', 'pipi kiri', 'pipi kanan', 'dagu']


def face_regions(face, regions=REGIONS):
    W, H = face.size
    return [face.crop((int(a * W), int(b * H), int(c * W), int(d * H))) for a, b, c, d in regions]
