import os
import uuid
import json
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity, get_jwt
from PIL import Image

from database.db import get_db
from services.acne import analyze_acne, worst_severity
from services.classifier import analyze_skin_image, skin_type_from_quiz, SKIN_CONDITIONS
from services.recommend import recommend_products

scan_bp = Blueprint('scan', __name__, url_prefix='/api')


def allowed_file(filename):
    return (
        '.' in filename and
        filename.rsplit('.', 1)[1].lower() in current_app.config['ALLOWED_EXTENSIONS']
    )


def remove_file(path):
    """Hapus foto dari upload yang gagal, supaya tidak tertinggal di static/uploads."""
    if os.path.exists(path):
        os.remove(path)


SIDE_FIELDS = {'photo_left': 'kiri', 'photo_right': 'kanan'}  # foto samping opsional, lihat analyze_acne(side=True)


def save_photo(file):
    """Simpan foto ke folder upload, diperkecil ke maks 1200 px. Return path-nya.
    ValueError bila file rusak, terpotong, atau bukan gambar walau berakhiran .jpg/.png."""
    ext = file.filename.rsplit('.', 1)[1].lower()
    upload_folder = current_app.config['UPLOAD_FOLDER']
    os.makedirs(upload_folder, exist_ok=True)
    path = os.path.join(upload_folder, f"{uuid.uuid4()}.{ext}")
    try:
        file.save(path)
    except Exception:
        remove_file(path)
        raise
    try:
        img = Image.open(path)
        img.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
        img.save(path, optimize=True, quality=85)
    except Exception as e:
        remove_file(path)
        current_app.logger.warning(f"Foto tidak bisa dibaca: {e}")
        raise ValueError('File foto rusak atau bukan gambar. Gunakan foto JPG atau PNG') from e
    return path


def relative(path):
    return f"static/uploads/{os.path.basename(path)}"


def acne_severity(acne, side_photos):
    """Tingkat keparahan jerawat terparah dari foto depan dan foto samping."""
    return worst_severity([acne, *(s['acne'] for s in side_photos)]) if acne else None


@scan_bp.route('/upload', methods=['POST'])
@jwt_required()
def upload():
    user_id = int(get_jwt_identity())

    if 'photo' not in request.files:
        return jsonify({'error': 'Tidak ada foto yang diupload'}), 400

    file = request.files['photo']
    if not file or file.filename == '':
        return jsonify({'error': 'Tidak ada file yang dipilih'}), 400

    # Foto samping kiri/kanan opsional: field kosong atau tidak dikirim = dilewati
    side_names = [k for k in SIDE_FIELDS if k in request.files and request.files[k].filename]
    sides = [request.files[k] for k in side_names]

    if not all(allowed_file(f.filename) for f in [file, *sides]):
        return jsonify({'error': 'Format file tidak didukung. Gunakan JPG, JPEG, atau PNG'}), 400

    # Jawaban kuesioner jenis kulit, mis. "[1,0,2,0]". Tidak ada = jenis kulit tidak ditampilkan.
    quiz = request.form.get('skin_quiz')
    try:
        skin_type = skin_type_from_quiz(json.loads(quiz)) if quiz else None
    except ValueError:  # termasuk JSON rusak
        return jsonify({'error': 'Jawaban kuesioner jenis kulit tidak valid'}), 400

    paths = []  # foto yang sudah tersimpan; semuanya dihapus bila langkah mana pun gagal

    def fail(message, status):
        for p in paths:
            remove_file(p)
        return jsonify({'error': message}), status

    try:
        for f in [file, *sides]:
            paths.append(save_photo(f))
    except ValueError as e:
        return fail(str(e), 400)
    except Exception as e:
        current_app.logger.error(f"Gagal menyimpan file foto: {e}")
        return fail('Gagal menyimpan file foto', 500)

    filepath, side_paths = paths[0], paths[1:]
    try:
        conditions, recommendations = analyze_skin_image(filepath, skin_type, side_paths)
        acne = analyze_acne(filepath)
        side_photos = [{'side': SIDE_FIELDS[k], 'photo_path': relative(p), 'acne': analyze_acne(p, side=True)}
                       for k, p in zip(side_names, side_paths)]
    except ValueError as e:
        return fail(str(e), 422)
    except Exception as e:
        current_app.logger.error(f"Gagal menjalankan analisis: {e}")
        return fail('Gagal menjalankan analisis kulit', 500)

    relative_path = relative(filepath)

    conn = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(
            """INSERT INTO scans (user_id, photo_path, conditions_detected, confidence_scores, recommendations, acne, side_photos)
               VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            (
                user_id,
                relative_path,
                json.dumps(list(conditions.keys())),
                json.dumps({k: v['confidence'] for k, v in conditions.items()}),
                json.dumps(recommendations),
                json.dumps(acne),
                json.dumps(side_photos) if side_photos else None
            )
        )
        scan_id = cursor.fetchone()['id']
        conn.commit()
    except Exception as e:
        current_app.logger.error(f"Gagal menyimpan hasil scan ke database: {e}")
        return fail('Gagal menyimpan hasil analisis', 500)
    finally:
        if conn:
            conn.close()

    return jsonify({
        'scan_id': scan_id,
        'conditions': conditions,
        'recommendations': recommendations,
        'acne': acne,
        'photo_path': relative_path,
        'side_photos': side_photos,
        'acne_severity': acne_severity(acne, side_photos)
    }), 201


@scan_bp.route('/scans/<int:scan_id>', methods=['GET'])
@jwt_required()
def get_scan(scan_id):
    user_id = int(get_jwt_identity())
    claims = get_jwt()

    conn = None
    try:
        conn = get_db()
        cursor = conn.cursor()

        if claims.get('role') == 'admin':
            cursor.execute("SELECT * FROM scans WHERE id = %s", (scan_id,))
        else:
            cursor.execute(
                "SELECT * FROM scans WHERE id = %s AND user_id = %s",
                (scan_id, user_id)
            )

        scan = cursor.fetchone()

        if not scan:
            return jsonify({'error': 'Scan tidak ditemukan'}), 404

        conditions_list = json.loads(scan['conditions_detected'])
        confidence_scores = json.loads(scan['confidence_scores'])
        recommendations = json.loads(scan['recommendations'])

        conditions = {}
        for cond in conditions_list:
            if cond in SKIN_CONDITIONS:
                conditions[cond] = {
                    'name': SKIN_CONDITIONS[cond]['name'],
                    'description': SKIN_CONDITIONS[cond]['description'],
                    'confidence': confidence_scores.get(cond, 0)
                }

        cursor.execute("""
            SELECT p.*,
                   COUNT(pr.id) as review_count,
                   COALESCE(AVG(pr.rating), 0) as avg_rating
            FROM products p
            LEFT JOIN product_reviews pr ON p.id = pr.product_id
            GROUP BY p.id
        """)
        products = recommend_products([dict(row) for row in cursor.fetchall()], conditions_list)

    except Exception as e:
        current_app.logger.error(f"Gagal mengambil data scan: {e}")
        return jsonify({'error': 'Gagal memuat data scan'}), 500
    finally:
        if conn:
            conn.close()

    acne = json.loads(scan['acne']) if scan['acne'] else None
    side_photos = json.loads(scan['side_photos']) if scan['side_photos'] else []
    return jsonify({
        'scan': dict(scan),
        'conditions': conditions,
        'recommendations': recommendations,
        'acne': acne,
        'side_photos': side_photos,
        'acne_severity': acne_severity(acne, side_photos),
        'products': products
    }), 200


@scan_bp.route('/history', methods=['GET'])
@jwt_required()
def api_history():
    user_id = int(get_jwt_identity())

    conn = None
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(
            "SELECT * FROM scans WHERE user_id = %s ORDER BY scan_date DESC LIMIT 50",
            (user_id,)
        )
        scans = []
        for row in cursor.fetchall():
            scan_dict = dict(row)
            scan_dict['conditions_detected'] = json.loads(scan_dict['conditions_detected'])
            scan_dict['confidence_scores'] = json.loads(scan_dict['confidence_scores'])
            scans.append(scan_dict)
    except Exception as e:
        current_app.logger.error(f"Gagal mengambil riwayat scan: {e}")
        return jsonify({'error': 'Gagal memuat riwayat scan'}), 500
    finally:
        if conn:
            conn.close()

    return jsonify(scans), 200
