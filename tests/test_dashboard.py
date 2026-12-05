import json
from datetime import datetime, timezone

from database.db import get_db
from routes import auth
from routes.dashboard import dashboard_bp, last_months
from services.skin_score import score_label, skin_score
from tests.test_api import login, make_app


def test_skin_score():
    assert skin_score(['normal'], {'normal': None}) == 100  # jenis kulit tidak mengurangi skor
    assert skin_score(['kombinasi', 'jerawat', 'pori'], {'jerawat': 70, 'pori': 55}) == 75
    assert skin_score(['jerawat'] * 1 + ['komedo', 'pori', 'flek', 'kerutan', 'kemerahan', 'kantung_mata'],
                      dict.fromkeys(['jerawat', 'komedo', 'pori', 'flek', 'kerutan', 'kemerahan', 'kantung_mata'], 100)) == 0
    assert [score_label(s) for s in (100, 85, 84, 70, 50, 49)] == [
        'Sangat baik', 'Sangat baik', 'Baik', 'Baik', 'Cukup', 'Perlu perhatian']


def test_last_months_crosses_year():
    months = last_months(datetime(2026, 2, 10, tzinfo=timezone.utc), 4)
    assert months == ['2025-11', '2025-12', '2026-01', '2026-02']


def add_scan(app, user_id, date, conditions, scores):
    with app.app_context():
        conn = get_db()
        conn.execute(
            """INSERT INTO scans (user_id, photo_path, scan_date, conditions_detected, confidence_scores, recommendations, acne)
               VALUES (%s, 'static/uploads/x.jpg', %s, %s, %s, '{}', %s)""",
            (user_id, date, json.dumps(conditions), json.dumps(scores), json.dumps({'count': 2, 'severity': 'ringan', 'boxes': []}))
        )
        conn.commit()
        conn.close()


def test_dashboard():
    auth.failed_logins.clear()
    app = make_app()
    app.register_blueprint(dashboard_bp)
    client = app.test_client()
    data = login(client, 'user123').json
    headers = {'Authorization': f"Bearer {data['token']}"}

    empty = client.get('/api/dashboard', headers=headers).json
    assert empty['total_scans'] == 0 and empty['latest'] is None and empty['first_scan_date'] is None
    assert len(empty['trend']) == 12 and all(m['score'] is None for m in empty['trend'])
    assert any(p['category'] == 'sunscreen' for p in empty['products'])  # tanpa scan tetap ada produk dasar
    assert empty['tip'] is not None

    now = datetime.now(timezone.utc)
    this_month = now.strftime('%Y-%m')
    uid = data['user']['id']
    add_scan(app, uid, f'{this_month}-01 08:00:00', ['kombinasi', 'jerawat', 'pori'], {'kombinasi': None, 'jerawat': 70, 'pori': 55})
    add_scan(app, uid, f'{this_month}-01 09:00:00', ['jerawat'], {'jerawat': 50})

    d = client.get('/api/dashboard', headers=headers).json
    assert d['total_scans'] == 2
    assert d['first_scan_date'] == f'{this_month}-01 08:00:00'
    assert d['skin_type'] == 'kombinasi'  # scan terakhir tanpa kuesioner: pakai jenis kulit sebelumnya
    assert d['latest']['score'] == 90 and d['latest']['score_label'] == 'Sangat baik'
    assert d['latest']['acne_count'] == 2
    assert d['score_change'] == 15
    assert d['trend'][-1] == {'month': this_month, 'score': 82, 'scans': 2}  # rata-rata 75 dan 90
    assert d['top_issues'][0] == {'key': 'jerawat', 'count': 2}
    assert 1 <= len(d['products']) <= 3

    # Scan user lain tidak ikut terhitung
    other = login(client, 'admin123', 'admin@test.com').json
    assert client.get('/api/dashboard', headers={'Authorization': f"Bearer {other['token']}"}).json['total_scans'] == 0


if __name__ == '__main__':
    test_skin_score(); test_last_months_crosses_year(); test_dashboard()
    print('ok')
