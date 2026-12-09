import io
import os
import tempfile

from flask import Flask
from PIL import Image
from flask_jwt_extended import JWTManager

from config import Config
from database.db import get_db, init_db
from routes import auth
from routes.auth import auth_bp
from routes.scan import scan_bp
from tests.pg import fresh_db


def make_app():
    """App dengan database dan folder upload sementara, supaya data asli tidak tersentuh."""
    tmp = tempfile.mkdtemp()
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config.update(DATABASE=fresh_db(), UPLOAD_FOLDER=os.path.join(tmp, 'uploads'))
    JWTManager(app)
    init_db(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(scan_bp)
    return app


def login(client, password, email='user@test.com'):
    return client.post('/api/auth/login', json={'email': email, 'password': password})


def test_login_limit():
    auth.failed_logins.clear()
    client = make_app().test_client()
    assert [login(client, 'salah').status_code for _ in range(5)] == [401] * 5
    assert login(client, 'user123').status_code == 429  # password benar pun ditolak sampai jendela lewat
    assert login(client, 'admin123', 'admin@test.com').status_code == 200  # email lain tidak ikut terkunci


def test_login_success_resets_count():
    auth.failed_logins.clear()
    client = make_app().test_client()
    for _ in range(4):
        login(client, 'salah')
    assert login(client, 'user123').status_code == 200
    assert [login(client, 'salah').status_code for _ in range(4)] == [401] * 4


def test_corrupt_upload_rejected_and_removed():
    auth.failed_logins.clear()
    app = make_app()
    client = app.test_client()
    token = login(client, 'user123').json['token']
    r = client.post('/api/upload', headers={'Authorization': f'Bearer {token}'},
                    data={'photo': (io.BytesIO(b'bukan gambar'), 'rusak.jpg')})
    assert r.status_code == 400, r.json
    assert os.listdir(app.config['UPLOAD_FOLDER']) == []


def png(color=(128, 128, 128)):
    buf = io.BytesIO()
    Image.new('RGB', (300, 300), color).save(buf, 'PNG')
    buf.seek(0)
    return buf


def upload(client, **files):
    token = login(client, 'user123').json['token']
    return client.post('/api/upload', headers={'Authorization': f'Bearer {token}'}, data=files)


def test_side_upload_failures_remove_all_photos():
    auth.failed_logins.clear()
    app = make_app()
    client = app.test_client()
    r = upload(client, photo=(png(), 'depan.png'), photo_left=(io.BytesIO(b'bukan gambar'), 'kiri.jpg'))
    assert r.status_code == 400, r.json  # foto samping rusak
    r = upload(client, photo=(png(), 'depan.png'), photo_right=(png(), 'kanan.png'))
    assert r.status_code == 422, r.json  # foto depan tanpa wajah: foto samping yang sudah tersimpan ikut dihapus
    assert os.listdir(app.config['UPLOAD_FOLDER']) == []


def test_upload_with_side_photos():
    face, side = os.environ.get('WAJAHKU_TEST_FACE'), os.environ.get('WAJAHKU_TEST_SIDE')
    if not (face and side):
        return  # dilewati: isi WAJAHKU_TEST_FACE dan WAJAHKU_TEST_SIDE dengan foto wajah depan dan samping
    auth.failed_logins.clear()
    client = make_app().test_client()
    r = upload(client, photo=(open(face, 'rb'), 'depan.jpg'), photo_left=(open(side, 'rb'), 'kiri.jpg'),
               photo_right=(open(side, 'rb'), 'kanan.jpg'))
    assert r.status_code == 201, r.json
    assert [x['side'] for x in r.json['side_photos']] == ['kiri', 'kanan'] and r.json['acne_severity']
    token = login(client, 'user123').json['token']
    d = client.get(f"/api/scans/{r.json['scan_id']}", headers={'Authorization': f'Bearer {token}'}).json
    assert d['side_photos'] == r.json['side_photos'] and d['acne_severity'] == r.json['acne_severity']


def test_extra_products_added_once():
    app = make_app()
    init_db(app)  # jalan kedua kali (restart server): produk tidak boleh dobel
    with app.app_context():
        rows = get_db().execute("SELECT bpom_number FROM products").fetchall()
    numbers = [r['bpom_number'] for r in rows]
    assert len(numbers) == len(set(numbers))
    assert 'NA18220107927' in numbers  # Implora Crystalice Eye Serum dari produk_tambahan.sql
    assert len(numbers) > 20  # 20 produk seed + produk tambahan


if __name__ == '__main__':
    test_login_limit(); test_login_success_resets_count(); test_corrupt_upload_rejected_and_removed()
    test_extra_products_added_once(); test_side_upload_failures_remove_all_photos(); test_upload_with_side_photos()
    print('ok')
