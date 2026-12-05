"""Skor kulit 0-100 untuk beranda. Bukan keluaran model: dihitung dari masalah kulit yang terdeteksi.

Tiap masalah kulit mengurangi skor sebesar seperlima keyakinan model (maks 20 poin per masalah),
jadi wajah tanpa masalah terdeteksi = 100, dan dua masalah dengan keyakinan 70% dan 55% = 75.
Jenis kulit tidak mengurangi skor karena bukan masalah.
"""

# Sama dengan SKIN_ISSUES di frontend/src/constants/skin.js (kusam masih ada di scan lama)
ISSUE_KEYS = ('jerawat', 'komedo', 'flek', 'pori', 'kusam', 'kemerahan', 'kerutan', 'kantung_mata')
TYPE_KEYS = ('kombinasi', 'kering', 'normal', 'berminyak', 'jenis_belum_pasti')

LABELS = ((85, 'Sangat baik'), (70, 'Baik'), (50, 'Cukup'), (0, 'Perlu perhatian'))


def issues_of(conditions, scores):
    """[(masalah, keyakinan 0-100)] dari conditions_detected sebuah scan, keyakinan tertinggi dulu."""
    found = [(c, scores.get(c) or 0) for c in conditions if c in ISSUE_KEYS]
    return sorted(found, key=lambda x: -x[1])


def skin_type_of(conditions):
    return next((c for c in conditions if c in TYPE_KEYS), None)


def skin_score(conditions, scores):
    penalty = sum(min(conf, 100) / 5 for _, conf in issues_of(conditions, scores))
    return max(0, round(100 - penalty))


def score_label(score):
    return next(name for limit, name in LABELS if score >= limit)
