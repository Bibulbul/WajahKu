import json
from collections import Counter
from datetime import datetime, timezone

from flask import Blueprint, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity

from database.db import get_db
from services.recommend import recommend_products
from services.skin_score import issues_of, score_label, skin_score, skin_type_of

dashboard_bp = Blueprint('dashboard', __name__, url_prefix='/api')

TREND_MONTHS = 12  # frontend memilih 3, 6, atau 12 bulan dari sini
PRODUCT_LIMIT = 3


def last_months(now, count):
    """['2026-01', ..., '2026-12'] berakhir di bulan sekarang (UTC), urut lama ke baru."""
    year, month = now.year, now.month
    keys = []
    for _ in range(count):
        keys.append(f'{year:04d}-{month:02d}')
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return keys[::-1]


def monthly_trend(scans, now):
    """Rata-rata skor kulit per bulan. Bulan tanpa scan = score None (garis grafik melompatinya)."""
    by_month = {}
    for s in scans:
        by_month.setdefault(s['scan_date'][:7], []).append(s['score'])
    return [
        {'month': key,
         'score': round(sum(by_month[key]) / len(by_month[key])) if key in by_month else None,
         'scans': len(by_month.get(key, []))}
        for key in last_months(now, TREND_MONTHS)
    ]


def daily_tip(cursor, conditions, today):
    """Satu langkah perawatan dari skincare_routines untuk kondisi scan terakhir, berganti tiap hari."""
    wanted = list(conditions) or ['normal']
    cursor.execute(
        """SELECT condition_type, step_title, step_description FROM skincare_routines
           WHERE condition_type = ANY(%s) ORDER BY condition_type, step_number""",
        (wanted,)
    )
    rows = cursor.fetchall()
    if not rows:
        return None
    return dict(rows[today.toordinal() % len(rows)])


def product_card(p):
    keys = ('id', 'name', 'brand', 'category', 'price', 'image_url', 'avg_rating', 'review_count', 'reasons')
    return {k: p.get(k) for k in keys}


@dashboard_bp.route('/dashboard', methods=['GET'])
@jwt_required()
def dashboard():
    """Ringkasan beranda user. Dihitung dari semua scan (riwayat /history dibatasi 50)."""
    user_id = int(get_jwt_identity())
    now = datetime.now(timezone.utc)

    conn = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(
            """SELECT id, scan_date, photo_path, conditions_detected, confidence_scores, acne
               FROM scans WHERE user_id = %s ORDER BY scan_date ASC, id ASC""",
            (user_id,)
        )
        scans = []
        for row in cursor.fetchall():
            conditions = json.loads(row['conditions_detected'])
            scores = json.loads(row['confidence_scores'])
            score = skin_score(conditions, scores)
            scans.append({
                'id': row['id'],
                'scan_date': row['scan_date'],
                'photo_path': row['photo_path'],
                'conditions': conditions,
                'skin_type': skin_type_of(conditions),
                'issues': [{'key': k, 'confidence': c} for k, c in issues_of(conditions, scores)],
                'acne_count': json.loads(row['acne'])['count'] if row['acne'] else None,
                'score': score,
                'score_label': score_label(score),
            })

        latest = scans[-1] if scans else None
        previous = scans[-2] if len(scans) > 1 else None

        # Jenis kulit dari scan terbaru yang mengisi kuesioner
        skin_type = next((s['skin_type'] for s in reversed(scans) if s['skin_type']), None)

        issue_counts = Counter(i['key'] for s in scans for i in s['issues'])

        cursor.execute("""
            SELECT p.*, COUNT(pr.id) AS review_count, COALESCE(AVG(pr.rating), 0) AS avg_rating
            FROM products p LEFT JOIN product_reviews pr ON p.id = pr.product_id
            GROUP BY p.id
        """)
        products = recommend_products([dict(r) for r in cursor.fetchall()],
                                      latest['conditions'] if latest else [], limit=PRODUCT_LIMIT)

        tip = daily_tip(cursor, latest['conditions'] if latest else [], now.date())
    except Exception as e:
        current_app.logger.error(f"Gagal menyusun dashboard: {e}")
        return jsonify({'error': 'Gagal memuat beranda'}), 500
    finally:
        if conn:
            conn.close()

    if latest:
        latest = {k: v for k, v in latest.items() if k != 'conditions'}

    return jsonify({
        'total_scans': len(scans),
        'first_scan_date': scans[0]['scan_date'] if scans else None,
        'skin_type': skin_type,
        'latest': latest,
        'score_change': latest['score'] - previous['score'] if previous else None,
        'trend': monthly_trend(scans, now),
        'top_issues': [{'key': k, 'count': n} for k, n in issue_counts.most_common(5)],
        'tip': tip,
        'products': [product_card(p) for p in products],
    }), 200
