import os
import re
import secrets
from datetime import date, datetime, timedelta
from flask import Blueprint, request, current_app, jsonify, url_for
from flask_jwt_extended import (
    create_access_token,
    jwt_required,
    get_jwt_identity,
)
from sqlalchemy.exc import IntegrityError
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from backend import db
from backend.models import (
    AdminAuditLog,
    ContentReport,
    PasswordResetToken,
    Post,
    Story,
    User,
    UserBlock,
    UserNotification,
)

main_bp = Blueprint("main", __name__, url_prefix="/api")

BIP_HANDLE_RE = re.compile(r"^[a-z0-9._]{3,30}$")


def normalize_bip_username(raw_value):
    cleaned = (raw_value or "").strip().lower().lstrip("@")
    return re.sub(r"[^a-z0-9._]", "", cleaned)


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
        if getattr(user, "name", None):
            full_name = user.name
        elif getattr(user, "username", None):
            full_name = user.username
    if first_name_only and full_name and full_name != "User":
        return full_name.split()[0]
    return full_name


def get_bip_handle(user):
    if not user:
        return "User"
    handle = getattr(user, "bip_username", None)
    if handle:
        return handle
    return get_display_name(user, first_name_only=True)


def set_user_password(user, raw_password):
    user.password_hash = generate_password_hash(raw_password)


def verify_user_password(user, raw_password):
    if not user or not raw_password or not getattr(user, "password_hash", None):
        return False
    try:
        return check_password_hash(user.password_hash, raw_password)
    except ValueError:
        return user.password_hash == raw_password


def resolve_user_by_identifier(raw_identifier):
    cleaned = (raw_identifier or "").strip()
    if not cleaned:
        return None
    normalized = normalize_bip_username(cleaned)
    if normalized:
        by_handle = User.query.filter_by(bip_username=normalized).first()
        if by_handle:
            return by_handle
    return User.query.filter(
        (User.username.ilike(cleaned)) | (User.email.ilike(cleaned.lower()))
    ).first()


def get_bilateral_blocked_user_ids(user_id):
    if not user_id:
        return set()
    rows = UserBlock.query.filter(
        (UserBlock.blocker_id == user_id) | (UserBlock.blocked_id == user_id)
    ).all()
    blocked_ids = set()
    for row in rows:
        if row.blocker_id == user_id:
            blocked_ids.add(row.blocked_id)
        if row.blocked_id == user_id:
            blocked_ids.add(row.blocker_id)
    blocked_ids.discard(user_id)
    return blocked_ids


def serialize_user(user):
    if not user:
        return None
    return {
        "id": user.id,
        "username": getattr(user, "username", None),
        "bip_username": getattr(user, "bip_username", None),
        "name": get_display_name(user, first_name_only=False),
        "first_name": get_display_name(user, first_name_only=True),
        "email": getattr(user, "email", None),
        "role": getattr(user, "role", "user"),
        "account_status": getattr(user, "account_status", "active"),
        "status_reason": getattr(user, "status_reason", None),
        "profile_photo": getattr(user, "profile_photo", None),
        "birth_date": user.birth_date.isoformat() if getattr(user, "birth_date", None) else None,
        "height": getattr(user, "height", None),
        "theme_preference": getattr(user, "theme_preference", "gold"),
    }


def serialize_notification(notif):
    return {
        "id": notif.id,
        "sender_id": notif.sender_id,
        "recipient_id": notif.recipient_id,
        "parent_id": notif.parent_id,
        "category": notif.category,
        "subject": notif.subject or "",
        "message": notif.message,
        "is_read": notif.is_read,
        "created_at": notif.created_at.strftime("%Y-%m-%d %H:%M:%S"),
    }


def serialize_report(report):
    return {
        "id": report.id,
        "reporter_id": report.reporter_id,
        "target_type": report.target_type,
        "target_id": report.target_id,
        "reason": report.reason,
        "details": report.details or "",
        "status": report.status,
        "admin_notes": report.admin_notes or "",
        "resolved_by_id": report.resolved_by_id,
        "created_at": report.created_at.strftime("%Y-%m-%d %H:%M:%S"),
        "resolved_at": report.resolved_at.strftime("%Y-%m-%d %H:%M:%S") if report.resolved_at else None,
    }


def require_admin():
    user = get_authenticated_user()
    if not user:
        return None, (jsonify({"status": "error", "message": "User not found."}), 404)
    if user.account_status != "active":
        return None, (jsonify({"status": "error", "message": "Account is not active."}), 403)
    if user.role != "admin":
        return None, (jsonify({"status": "error", "message": "Admin access required."}), 403)
    return user, None


def create_notification(sender_id, recipient_id, message, category="general", subject="", parent_id=None):
    notif = UserNotification(
        sender_id=sender_id,
        recipient_id=recipient_id,
        parent_id=parent_id,
        category=category,
        subject=subject,
        message=message,
        is_read=False,
    )
    db.session.add(notif)
    return notif


def log_admin_action(admin_id, action, target_type, target_id, reason=None):
    entry = AdminAuditLog(
        admin_id=admin_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        reason=reason,
    )
    db.session.add(entry)
    return entry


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

    if user.account_status != "active":
        return jsonify({
            "status": "error",
            "message": f"Account status: {user.account_status}.",
            "reason": user.status_reason or "",
        }), 403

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

    new_user = User(
        username=name,
        email=email,
        role="user",
        account_status="active",
    )
    if hasattr(new_user, "name"):
        new_user.name = name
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


@main_bp.route("/profile", methods=["GET", "POST", "PUT", "PATCH"])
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

    new_name = (data.get("name") or "").strip()
    if new_name:
        user.username = new_name
        if hasattr(user, "name"):
            user.name = new_name

    if "bip_username" in data:
        raw_handle = data.get("bip_username")
        if raw_handle is None or str(raw_handle).strip() == "":
            user.bip_username = None
        else:
            normalized_handle = normalize_bip_username(raw_handle)
            if not BIP_HANDLE_RE.match(normalized_handle):
                return jsonify({
                    "status": "error",
                    "message": "BIP username must be 3-30 chars using lowercase letters, numbers, dots or underscores.",
                }), 400

            existing_handle_user = User.query.filter(
                User.bip_username == normalized_handle,
                User.id != user.id,
            ).first()
            if existing_handle_user:
                return jsonify({
                    "status": "error",
                    "message": "This BIP username is already taken. Choose another one.",
                }), 409

            user.bip_username = normalized_handle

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

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({
            "status": "error",
            "message": "This BIP username is already taken. Choose another one.",
        }), 409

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


@main_bp.route("/bip/users/blocked", methods=["GET"])
@jwt_required()
def list_blocked_users():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    i_blocked = UserBlock.query.filter_by(blocker_id=user.id).all()
    blocked_me = UserBlock.query.filter_by(blocked_id=user.id).all()

    blocked_users_list = []
    for row in i_blocked:
        target = User.query.get(row.blocked_id)
        if target:
            blocked_users_list.append({
                "id": target.id,
                "username": get_bip_handle(target),
            })

    blocked_by_users_list = []
    for row in blocked_me:
        other = User.query.get(row.blocker_id)
        if other:
            blocked_by_users_list.append({
                "id": other.id,
                "username": get_bip_handle(other),
            })

    return jsonify({
        "status": "success",
        "blocked_users": blocked_users_list,
        "blocked_by_users": blocked_by_users_list,
    }), 200


@main_bp.route("/bip/users/block", methods=["POST"])
@jwt_required()
def block_bip_user():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    blocked_user_id = data.get("blocked_user_id")
    blocked_username = (data.get("blocked_username") or "").strip()

    target_user = None
    if blocked_user_id is not None:
        try:
            target_user = User.query.get(int(blocked_user_id))
        except (ValueError, TypeError):
            target_user = None

    if not target_user and blocked_username:
        target_user = resolve_user_by_identifier(blocked_username)

    if not target_user:
        return jsonify({"status": "error", "message": "Target user not found."}), 404

    if target_user.id == user.id:
        return jsonify({"status": "error", "message": "You cannot block yourself."}), 400

    existing = UserBlock.query.filter_by(
        blocker_id=user.id,
        blocked_id=target_user.id,
    ).first()

    if not existing:
        block_entry = UserBlock(blocker_id=user.id, blocked_id=target_user.id)
        db.session.add(block_entry)
        db.session.commit()

    return jsonify({
        "status": "success",
        "blocked_user": {
            "id": target_user.id,
            "username": get_bip_handle(target_user),
        },
    }), 200


@main_bp.route("/bip/posts", methods=["GET", "POST"])
@jwt_required()
def handle_bip_posts():
    user = get_authenticated_user()
    user_handle = get_bip_handle(user)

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
            author_name=user_handle,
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

    blocked_ids = get_bilateral_blocked_user_ids(user.id if user else None)
    posts = Post.query.filter_by(is_deleted=False).order_by(Post.created_at.desc()).all()
    if blocked_ids:
        posts = [p for p in posts if p.user_id not in blocked_ids]
    return jsonify([p.to_dict() for p in posts]), 200


@main_bp.route("/bip/posts/<int:post_id>", methods=["DELETE"])
@jwt_required()
def delete_bip_post(post_id):
    user = get_authenticated_user()
    post = Post.query.get_or_404(post_id)
    if post.user_id is not None and user and post.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    data = request.get_json(silent=True) or {}
    reason = (data.get("reason") or "Deleted by user").strip()

    post.is_deleted = True
    post.deleted_at = datetime.utcnow()
    post.deleted_by_id = user.id if user else None
    post.deletion_reason = reason
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/bip/stories", methods=["GET", "POST"])
@jwt_required()
def handle_bip_stories():
    user = get_authenticated_user()
    user_handle = get_bip_handle(user)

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
            author_name=user_handle,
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

    blocked_ids = get_bilateral_blocked_user_ids(user.id if user else None)
    stories = Story.query.filter_by(is_deleted=False).order_by(Story.created_at.desc()).all()
    if blocked_ids:
        stories = [s for s in stories if s.user_id not in blocked_ids]
    return jsonify([s.to_dict() for s in stories]), 200


@main_bp.route("/bip/stories/<int:story_id>", methods=["DELETE"])
@jwt_required()
def delete_bip_story(story_id):
    user = get_authenticated_user()
    story = Story.query.get_or_404(story_id)
    if story.user_id is not None and user and story.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    data = request.get_json(silent=True) or {}
    reason = (data.get("reason") or "Deleted by user").strip()

    story.is_deleted = True
    story.deleted_at = datetime.utcnow()
    story.deleted_by_id = user.id if user else None
    story.deletion_reason = reason
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/reports", methods=["POST"])
@jwt_required()
def create_report():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    target_type = (data.get("target_type") or "").strip().lower()
    target_id = data.get("target_id")
    reason = (data.get("reason") or "").strip()
    details = (data.get("details") or "").strip()

    if target_type not in ("post", "story", "user") or not target_id or not reason:
        return jsonify({"status": "error", "message": "target_type, target_id and reason are required."}), 400

    try:
        target_id_int = int(target_id)
    except (ValueError, TypeError):
        return jsonify({"status": "error", "message": "Invalid target_id."}), 400

    report = ContentReport(
        reporter_id=user.id,
        target_type=target_type,
        target_id=target_id_int,
        reason=reason,
        details=details,
        status="open",
    )
    db.session.add(report)
    db.session.flush()

    create_notification(
        sender_id=user.id,
        recipient_id=None,
        category="report",
        subject=f"Report #{report.id}: {target_type} #{target_id_int}",
        message=f"Reason: {reason}. Details: {details}" if details else f"Reason: {reason}",
    )
    db.session.commit()

    return jsonify({"status": "success", "report": serialize_report(report)}), 201


@main_bp.route("/notifications", methods=["GET", "POST"])
@jwt_required()
def handle_notifications():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        message = (data.get("message") or "").strip()
        subject = (data.get("subject") or "").strip()
        category = (data.get("category") or "feedback").strip()
        parent_id = data.get("parent_id")

        if not message:
            return jsonify({"status": "error", "message": "Message is required."}), 400

        parent_id_int = None
        if parent_id is not None:
            try:
                parent_id_int = int(parent_id)
            except (ValueError, TypeError):
                return jsonify({"status": "error", "message": "Invalid parent_id."}), 400

        notif = create_notification(
            sender_id=user.id,
            recipient_id=None,
            parent_id=parent_id_int,
            category=category,
            subject=subject,
            message=message,
        )
        db.session.commit()
        return jsonify({"status": "success", "notification": serialize_notification(notif)}), 201

    if user.role == "admin":
        items = (
            UserNotification.query.filter(
                (UserNotification.recipient_id == user.id)
                | (UserNotification.sender_id == user.id)
                | (UserNotification.recipient_id.is_(None))
            )
            .order_by(UserNotification.created_at.desc())
            .all()
        )
    else:
        items = (
            UserNotification.query.filter(
                (UserNotification.recipient_id == user.id) | (UserNotification.sender_id == user.id)
            )
            .order_by(UserNotification.created_at.desc())
            .all()
        )
    return jsonify([serialize_notification(n) for n in items]), 200


@main_bp.route("/notifications/<int:notif_id>/read", methods=["PATCH", "POST"])
@jwt_required()
def mark_notification_read(notif_id):
    user = get_authenticated_user()
    notif = UserNotification.query.get_or_404(notif_id)
    if user.role != "admin" and notif.recipient_id != user.id:
        return jsonify({"status": "error", "message": "Forbidden"}), 403
    notif.is_read = True
    db.session.commit()
    return jsonify({"status": "success", "notification": serialize_notification(notif)}), 200


@main_bp.route("/admin/reports", methods=["GET"])
@jwt_required()
def admin_list_reports():
    admin, err = require_admin()
    if err:
        return err

    reports = ContentReport.query.order_by(ContentReport.created_at.desc()).all()
    result = []
    for rep in reports:
        item_data = serialize_report(rep)
        if rep.target_type == "post":
            target = Post.query.get(rep.target_id)
            item_data["target"] = target.to_dict() if target else None
        elif rep.target_type == "story":
            target = Story.query.get(rep.target_id)
            item_data["target"] = target.to_dict() if target else None
        elif rep.target_type == "user":
            target = User.query.get(rep.target_id)
            item_data["target"] = serialize_user(target) if target else None
        result.append(item_data)

    return jsonify(result), 200


@main_bp.route("/admin/reports/<int:report_id>/resolve", methods=["POST"])
@jwt_required()
def admin_resolve_report(report_id):
    admin, err = require_admin()
    if err:
        return err

    report = ContentReport.query.get_or_404(report_id)
    data = request.get_json(silent=True) or {}
    decision = (data.get("decision") or "dismiss").strip().lower()
    reason = (data.get("reason") or report.reason or "Policy violation").strip()
    admin_notes = (data.get("admin_notes") or "").strip()

    if decision not in ("delete_content", "dismiss"):
        return jsonify({"status": "error", "message": "Invalid decision."}), 400

    if decision == "delete_content":
        author_id = None
        if report.target_type == "post":
            post = Post.query.get(report.target_id)
            if post:
                author_id = post.user_id
                post.is_deleted = True
                post.deleted_at = datetime.utcnow()
                post.deleted_by_id = admin.id
                post.deletion_reason = reason
            log_admin_action(admin.id, "delete_post", "post", report.target_id, reason)
        elif report.target_type == "story":
            story = Story.query.get(report.target_id)
            if story:
                author_id = story.user_id
                story.is_deleted = True
                story.deleted_at = datetime.utcnow()
                story.deleted_by_id = admin.id
                story.deletion_reason = reason
            log_admin_action(admin.id, "delete_story", "story", report.target_id, reason)

        if author_id:
            create_notification(
                sender_id=admin.id,
                recipient_id=author_id,
                category="moderation",
                subject="Content removed",
                message=f"Your {report.target_type} was removed. Reason: {reason}. Please avoid repeating this.",
            )

        create_notification(
            sender_id=admin.id,
            recipient_id=report.reporter_id,
            category="report",
            subject="Report resolved",
            message=f"The reported {report.target_type} was reviewed and removed.",
        )
        report.status = "resolved"
    else:
        report.status = "dismissed"

    report.admin_notes = admin_notes
    report.resolved_by_id = admin.id
    report.resolved_at = datetime.utcnow()
    db.session.commit()

    return jsonify({"status": "success", "report": serialize_report(report)}), 200


@main_bp.route("/admin/notifications/reply", methods=["POST"])
@jwt_required()
def admin_reply_notification():
    admin, err = require_admin()
    if err:
        return err

    data = request.get_json(silent=True) or {}
    recipient_id = data.get("recipient_id")
    message = (data.get("message") or "").strip()
    subject = (data.get("subject") or "Admin message").strip()
    parent_id = data.get("parent_id")

    if not recipient_id or not message:
        return jsonify({"status": "error", "message": "recipient_id and message are required."}), 400

    try:
        recipient_id_int = int(recipient_id)
    except (ValueError, TypeError):
        return jsonify({"status": "error", "message": "Invalid recipient_id."}), 400

    recipient = User.query.get(recipient_id_int)
    if not recipient:
        return jsonify({"status": "error", "message": "Recipient not found."}), 404

    parent_id_int = None
    if parent_id is not None:
        try:
            parent_id_int = int(parent_id)
        except (ValueError, TypeError):
            return jsonify({"status": "error", "message": "Invalid parent_id."}), 400

    notif = create_notification(
        sender_id=admin.id,
        recipient_id=recipient.id,
        parent_id=parent_id_int,
        category="reply",
        subject=subject,
        message=message,
    )
    db.session.commit()

    return jsonify({"status": "success", "notification": serialize_notification(notif)}), 201


@main_bp.route("/admin/users", methods=["GET"])
@jwt_required()
def admin_list_users():
    admin, err = require_admin()
    if err:
        return err

    users = User.query.order_by(User.id.asc()).all()
    return jsonify([serialize_user(u) for u in users]), 200


@main_bp.route("/admin/users/<int:user_id>/status", methods=["POST"])
@jwt_required()
def admin_update_user_status(user_id):
    admin, err = require_admin()
    if err:
        return err

    target_user = User.query.get_or_404(user_id)
    data = request.get_json(silent=True) or {}
    status = (data.get("status") or "").strip().lower()
    reason = (data.get("reason") or "Improper use").strip()

    if status not in ("active", "deactivated", "banned", "deleted"):
        return jsonify({"status": "error", "message": "Invalid status."}), 400

    target_user.account_status = status
    target_user.status_reason = reason
    target_user.status_updated_at = datetime.utcnow()

    action_map = {
        "active": "activate_user",
        "deactivated": "deactivate_user",
        "banned": "ban_user",
        "deleted": "delete_user",
    }
    log_admin_action(admin.id, action_map[status], "user", target_user.id, reason)

    create_notification(
        sender_id=admin.id,
        recipient_id=target_user.id,
        category="account",
        subject=f"Account {status}",
        message=f"Your account status is now {status}. Reason: {reason}",
    )
    db.session.commit()

    return jsonify({"status": "success", "user": serialize_user(target_user)}), 200