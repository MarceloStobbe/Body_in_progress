import os
import secrets
from datetime import date, datetime, timedelta
from flask import Blueprint, request, current_app, jsonify, url_for
from flask_jwt_extended import (
    create_access_token,
    jwt_required,
    get_jwt_identity,
)
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from backend import db
from backend.models import PasswordResetToken, Post, Story, User

main_bp = Blueprint("main", __name__, url_prefix="/api")


def get_authenticated_user():
    identity = get_jwt_identity()
    if identity is None:
        return None
    try:
        return User.query.get(int(identity))
    except (ValueError, TypeError):
        return User.query.get(identity)


def get_display_name(user, first_name_only=False):
    full_name = "User"
    if user:
        if getattr(user, "username", None):
            full_name = user.username
        elif getattr(user, "name", None):
            full_name = user.name
    if first_name_only and full_name and full_name != "User":
        return full_name.split()[0]
    return full_name


def set_user_password(user, raw_password):
    user.password_hash = generate_password_hash(raw_password)


def verify_user_password(user, raw_password):
    if not user or not raw_password or not getattr(user, "password_hash", None):
        return False
    try:
        return check_password_hash(user.password_hash, raw_password)
    except ValueError:
        return user.password_hash == raw_password


def serialize_user(user):
    if not user:
        return None
    return {
        "id": user.id,
        "username": getattr(user, "username", None),
        "name": get_display_name(user, first_name_only=False),
        "first_name": get_display_name(user, first_name_only=True),
        "email": getattr(user, "email", None),
        "profile_photo": getattr(user, "profile_photo", None),
        "birth_date": user.birth_date.isoformat() if getattr(user, "birth_date", None) else None,
        "height": getattr(user, "height", None),
        "theme_preference": getattr(user, "theme_preference", "gold"),
    }


@main_bp.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"}), 200


@main_bp.route("/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or request.form
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    user = User.query.filter_by(email=email).first()

    if not user or not verify_user_password(user, password):
        return jsonify({"status": "error", "message": "Invalid email or password."}), 401

    access_token = create_access_token(identity=str(user.id))
    return jsonify({
        "status": "success",
        "access_token": access_token,
        "user": serialize_user(user),
    }), 200


@main_bp.route("/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or request.form
    name = (data.get("name") or data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not name or not email or not password:
        return jsonify({"status": "error", "message": "Name, email and password are required."}), 400

    if len(password) < 8:
        return jsonify({"status": "error", "message": "Password must be at least 8 characters."}), 400

    if User.query.filter_by(email=email).first():
        return jsonify({"status": "error", "message": "Email already registered."}), 409

    base_username = name
    candidate_username = base_username
    counter = 1
    while User.query.filter_by(username=candidate_username).first():
        candidate_username = f"{base_username}_{counter}"
        counter += 1

    new_user = User(username=candidate_username, email=email)
    set_user_password(new_user, password)
    db.session.add(new_user)
    db.session.commit()

    access_token = create_access_token(identity=str(new_user.id))
    return jsonify({
        "status": "success",
        "access_token": access_token,
        "user": serialize_user(new_user),
    }), 201


@main_bp.route("/auth/forgot-password", methods=["POST"])
def forgot_password():
    data = request.get_json(silent=True) or request.form
    email = (data.get("email") or "").strip().lower()

    if not email or "@" not in email:
        return jsonify({"status": "error", "message": "Please enter a valid email address."}), 400

    user = User.query.filter_by(email=email).first()
    frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    dev_token = None

    if user:
        PasswordResetToken.query.filter_by(user_id=user.id, used=False).update({"used": True})
        token = secrets.token_urlsafe(32)
        reset_entry = PasswordResetToken(
            user_id=user.id,
            token=token,
            expires_at=datetime.utcnow() + timedelta(minutes=30),
            used=False,
        )
        db.session.add(reset_entry)
        db.session.commit()

        reset_link = f"{frontend_url}/login?token={token}"
        print(f"\n[DEV RESET LINK for {user.email}] {reset_link}\n")
        dev_token = token

    payload = {
        "status": "success",
        "message": "Reset link generated in terminal (email service not enabled yet).",
    }
    if dev_token and os.environ.get("FLASK_ENV") != "production":
        payload["reset_token"] = dev_token

    return jsonify(payload), 200


@main_bp.route("/auth/reset-password", methods=["POST"])
def reset_password():
    data = request.get_json(silent=True) or request.form
    token = (data.get("token") or "").strip()
    new_password = data.get("password") or ""

    if not token or len(new_password) < 8:
        return jsonify({"status": "error", "message": "Valid token and password (min. 8 chars) are required."}), 400

    reset_entry = PasswordResetToken.query.filter_by(token=token, used=False).first()
    if not reset_entry:
        return jsonify({"status": "error", "message": "Invalid or already used reset token."}), 400

    if reset_entry.expires_at < datetime.utcnow():
        return jsonify({"status": "error", "message": "Reset token has expired."}), 400

    user = User.query.get(reset_entry.user_id)
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    set_user_password(user, new_password)
    reset_entry.used = True
    db.session.commit()

    return jsonify({"status": "success", "message": "Password updated successfully."}), 200


@main_bp.route("/auth/me", methods=["GET"])
@jwt_required()
def me():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404
    return jsonify({"status": "success", "user": serialize_user(user)}), 200


@main_bp.route("/profile", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def profile():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        return jsonify({"status": "success", "user": serialize_user(user)}), 200

    data = request.get_json(silent=True) or request.form

    if "new_password" in data and data.get("new_password") is not None:
        new_password = data.get("new_password") or ""
        confirm_password = data.get("confirm_password") or ""
        if not new_password or new_password != confirm_password:
            return jsonify({"status": "error", "message": "Passwords do not match."}), 400
        set_user_password(user, new_password)
        db.session.commit()
        return jsonify({"status": "success", "message": "Password updated successfully!"}), 200

    new_name = (data.get("name") or data.get("username") or "").strip()
    if new_name:
        user.username = new_name

    if "birth_date" in data:
        birth_date_str = data.get("birth_date")
        if birth_date_str:
            try:
                user.birth_date = date.fromisoformat(str(birth_date_str))
            except ValueError:
                return jsonify({"status": "error", "message": "Invalid birth_date format."}), 400
        else:
            user.birth_date = None

    if "height" in data:
        height_raw = str(data.get("height") or "").replace(",", ".").strip()
        if height_raw:
            try:
                user.height = float(height_raw)
            except ValueError:
                return jsonify({"status": "error", "message": "Invalid height value."}), 400
        else:
            user.height = None

    if "theme_preference" in data and data.get("theme_preference"):
        user.theme_preference = str(data.get("theme_preference")).strip()

    photo = request.files.get("profile_photo")
    if photo and photo.filename != "":
        filename = secure_filename(photo.filename)
        unique_filename = f"user_{user.id}_{filename}"
        upload_folder = os.path.join(current_app.root_path, "static", "uploads", "profile_photos")
        os.makedirs(upload_folder, exist_ok=True)
        photo.save(os.path.join(upload_folder, unique_filename))
        user.profile_photo = unique_filename

    db.session.commit()
    return jsonify({
        "status": "success",
        "message": "Profile updated successfully!",
        "user": serialize_user(user),
    }), 200


@main_bp.route("/water/log", methods=["POST"])
@jwt_required()
def log_water():
    data = request.get_json(silent=True) or {}
    amount = data.get("amount")
    log_date = data.get("date", str(date.today()))
    return jsonify({"status": "success", "amount": amount, "date": log_date}), 200


@main_bp.route("/bip/posts", methods=["GET", "POST"])
@jwt_required()
def handle_bip_posts():
    user = get_authenticated_user()
    user_name = get_display_name(user, first_name_only=True)

    if request.method == "POST":
        media_file = request.files.get("media_file")
        caption = request.form.get("caption", "")
        music = request.form.get("music", "")
        music_preview_url = request.form.get("music_preview_url", "")
        is_muted = request.form.get("is_muted") == "true"

        if not media_file or media_file.filename == "":
            return jsonify({"status": "error", "message": "No media file provided"}), 400

        filename = secure_filename(media_file.filename)
        upload_folder = os.path.join(current_app.root_path, "static", "uploads", "bip_posts")
        os.makedirs(upload_folder, exist_ok=True)
        media_file.save(os.path.join(upload_folder, filename))

        media_url = url_for("static", filename=f"uploads/bip_posts/{filename}", _external=True)
        is_video = bool(media_file.mimetype and media_file.mimetype.startswith("video/"))

        new_post = Post(
            user_id=user.id if user else None,
            author_name=user_name,
            media_url=media_url,
            is_video=is_video,
            caption=caption,
            music=music,
            music_preview_url=music_preview_url,
            is_muted=is_muted,
        )
        db.session.add(new_post)
        db.session.commit()
        return jsonify({"status": "success", "post": new_post.to_dict()}), 201

    posts = Post.query.order_by(Post.created_at.desc()).all()
    return jsonify([p.to_dict() for p in posts]), 200


@main_bp.route("/bip/posts/<int:post_id>", methods=["DELETE"])
@jwt_required()
def delete_bip_post(post_id):
    user = get_authenticated_user()
    post = Post.query.get_or_404(post_id)
    if post.user_id is not None and user and post.user_id != user.id:
        return jsonify({"status": "error", "message": "Forbidden"}), 403
    db.session.delete(post)
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/bip/stories", methods=["GET", "POST"])
@jwt_required()
def handle_bip_stories():
    user = get_authenticated_user()
    user_name = get_display_name(user, first_name_only=True)

    if request.method == "POST":
        media_file = request.files.get("media_file")
        caption = request.form.get("caption", "")
        music = request.form.get("music", "")
        music_preview_url = request.form.get("music_preview_url", "")
        is_muted = request.form.get("is_muted") == "true"

        if not media_file or media_file.filename == "":
            return jsonify({"status": "error", "message": "No media file provided"}), 400

        filename = secure_filename(media_file.filename)
        upload_folder = os.path.join(current_app.root_path, "static", "uploads", "bip_stories")
        os.makedirs(upload_folder, exist_ok=True)
        media_file.save(os.path.join(upload_folder, filename))

        media_url = url_for("static", filename=f"uploads/bip_stories/{filename}", _external=True)
        is_video = bool(media_file.mimetype and media_file.mimetype.startswith("video/"))

        new_story = Story(
            user_id=user.id if user else None,
            author_name=user_name,
            media_url=media_url,
            is_video=is_video,
            caption=caption,
            music=music,
            music_preview_url=music_preview_url,
            is_muted=is_muted,
        )
        db.session.add(new_story)
        db.session.commit()
        return jsonify({"status": "success", "story": new_story.to_dict()}), 201

    stories = Story.query.order_by(Story.created_at.desc()).all()
    return jsonify([s.to_dict() for s in stories]), 200


@main_bp.route("/bip/stories/<int:story_id>", methods=["DELETE"])
@jwt_required()
def delete_bip_story(story_id):
    user = get_authenticated_user()
    story = Story.query.get_or_404(story_id)
    if story.user_id is not None and user and story.user_id != user.id:
        return jsonify({"status": "error", "message": "Forbidden"}), 403
    db.session.delete(story)
    db.session.commit()
    return jsonify({"status": "success"}), 200