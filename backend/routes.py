import base64
import json
import mimetypes
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from flask import Blueprint, request, jsonify
from flask_jwt_extended import (
    create_access_token,
    jwt_required,
    get_jwt_identity,
    verify_jwt_in_request,
)
from sqlalchemy.exc import IntegrityError
from werkzeug.security import generate_password_hash, check_password_hash
from backend import db
from backend.models import (
    AdminAuditLog,
    ContentReport,
    PasswordResetToken,
    PlaylistTrack,
    Post,
    ProgressEntry,
    SleepLog,
    SleepSetting,
    Story,
    User,
    UserAppState,
    UserBlock,
    UserInteractionLog,
    UserNotification,
    WaterLog,
    WaterSetting,
    WorkoutRoutine,
    WorkoutSession,
)

main_bp = Blueprint("main", __name__, url_prefix="/api")

BIP_HANDLE_RE = re.compile(r"^[a-z0-9._]{3,30}$")


def utc_now_naive():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def file_storage_to_data_url(file_storage, default_mime="application/octet-stream"):
    if not file_storage or not getattr(file_storage, "filename", ""):
        return None
    raw_bytes = file_storage.read()
    if not raw_bytes:
        return None
    mime_type = (
        getattr(file_storage, "mimetype", None)
        or mimetypes.guess_type(file_storage.filename)[0]
        or default_mime
    )
    encoded = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def normalize_bip_username(raw_value):
    cleaned = (raw_value or "").strip().lower().lstrip("@")
    return re.sub(r"[^a-z0-9._]", "", cleaned)


def get_authenticated_user():
    identity = get_jwt_identity()
    if identity is None:
        return None
    try:
        return db.session.get(User, int(identity))
    except (ValueError, TypeError):
        return db.session.get(User, identity)


def get_optional_authenticated_user():
    try:
        verify_jwt_in_request(optional=True)
        return get_authenticated_user()
    except Exception:
        return None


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


def parse_iso_date(raw_value, fallback=None):
    if not raw_value:
        return fallback
    if isinstance(raw_value, date) and not isinstance(raw_value, datetime):
        return raw_value
    try:
        return date.fromisoformat(str(raw_value)[:10])
    except ValueError:
        return fallback


def parse_json_safe(raw_value, default):
    if not raw_value:
        return default
    if isinstance(raw_value, (dict, list)):
        return raw_value
    try:
        return json.loads(raw_value)
    except (TypeError, ValueError):
        return default


def persist_interaction_event(user_id, source, event_type, path="", details=None, occurred_at_raw=None):
    occurred_dt = utc_now_naive()
    if occurred_at_raw:
        try:
            occurred_dt = datetime.fromisoformat(
                str(occurred_at_raw).replace("Z", "+00:00")
            ).replace(tzinfo=None)
        except ValueError:
            pass
    entry = UserInteractionLog(
        user_id=user_id,
        source=(source or "frontend")[:60],
        event_type=(event_type or "click")[:80],
        path=(path or "")[:255],
        details_json=json.dumps(details if isinstance(details, dict) else {"value": details}),
        occurred_at=occurred_dt,
    )
    db.session.add(entry)
    return entry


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


def serialize_water_log(entry):
    return {
        "id": entry.id,
        "date": entry.log_date.isoformat(),
        "amount": entry.amount_liters,
        "logged_at": entry.logged_at.strftime("%Y-%m-%d %H:%M:%S"),
    }


def serialize_sleep_log(entry):
    return {
        "id": entry.id,
        "date": entry.log_date.isoformat(),
        "hours": entry.hours,
        "quality": entry.quality,
        "notes": entry.notes or "",
        "created_at": entry.created_at.strftime("%Y-%m-%d %H:%M:%S"),
    }


def serialize_routine(routine):
    return {
        "id": routine.id,
        "client_id": routine.client_id,
        "name": routine.name,
        "level": routine.level,
        "exercises": parse_json_safe(routine.exercises_json, []),
        "updated_at": routine.updated_at.strftime("%Y-%m-%d %H:%M:%S") if routine.updated_at else None,
    }


def serialize_workout_session(session):
    return {
        "id": session.id,
        "client_id": session.client_id,
        "routine_name": session.routine_name or "",
        "duration_seconds": session.duration_seconds,
        "total_volume_kg": session.total_volume_kg,
        "completed_at": session.completed_at.strftime("%Y-%m-%d %H:%M:%S") if session.completed_at else None,
        "payload": parse_json_safe(session.payload_json, {}),
    }


def serialize_progress_entry(entry):
    return {
        "id": entry.id,
        "client_id": entry.client_id,
        "date": entry.entry_date.isoformat(),
        "weight_kg": entry.weight_kg,
        "body_fat_pct": entry.body_fat_pct,
        "measurements": parse_json_safe(entry.measurements_json, {}),
        "notes": entry.notes or "",
        "created_at": entry.created_at.strftime("%Y-%m-%d %H:%M:%S") if entry.created_at else None,
    }


def serialize_playlist_track(track):
    return {
        "id": track.id,
        "client_id": track.client_id,
        "title": track.title,
        "url": track.url,
        "category": track.category or "",
        "sort_order": track.sort_order,
        "created_at": track.created_at.strftime("%Y-%m-%d %H:%M:%S") if track.created_at else None,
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
    return jsonify({
        "status": "ok",
        "database": db.engine.dialect.name,
    }), 200


@main_bp.route("/interactions", methods=["GET", "POST"])
@main_bp.route("/auth/interactions", methods=["POST"])
@main_bp.route("/workout/interactions", methods=["POST"])
@main_bp.route("/layout/interactions", methods=["POST"])
def handle_interactions():
    user = get_optional_authenticated_user()
    if request.method == "GET":
        if not user:
            return jsonify({"status": "error", "message": "Authentication required."}), 401
        items = (
            UserInteractionLog.query.filter_by(user_id=user.id)
            .order_by(UserInteractionLog.occurred_at.desc(), UserInteractionLog.id.desc())
            .limit(200)
            .all()
        )
        return jsonify({"status": "success", "interactions": [i.to_dict() for i in items]}), 200

    data = request.get_json(silent=True) or {}
    event_type = (data.get("event_type") or data.get("type") or "click").strip()
    source = (data.get("source") or request.path or "frontend").strip()
    path = (data.get("path") or request.headers.get("X-Page-Path") or "").strip()
    details = data.get("details") if isinstance(data.get("details"), dict) else data
    occurred_at_raw = data.get("occurred_at") or data.get("created_at")

    entry = persist_interaction_event(
        user_id=user.id if user else None,
        source=source,
        event_type=event_type,
        path=path,
        details=details,
        occurred_at_raw=occurred_at_raw,
    )
    db.session.commit()
    return jsonify({"status": "success", "interaction": entry.to_dict()}), 201


@main_bp.route("/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or request.form
    identifier = (data.get("email") or data.get("username") or data.get("identifier") or "").strip()
    password = data.get("password") or ""
    user = (
        User.query.filter_by(email=identifier.lower()).first()
        if "@" in identifier
        else resolve_user_by_identifier(identifier)
    )

    if not user or not verify_user_password(user, password):
        persist_interaction_event(None, "auth", "login_failed", "/api/auth/login", {"identifier": identifier})
        db.session.commit()
        return jsonify({"status": "error", "message": "Invalid credentials."}), 401

    if user.account_status != "active":
        persist_interaction_event(user.id, "auth", "login_blocked", "/api/auth/login", {"status": user.account_status})
        db.session.commit()
        return jsonify({
            "status": "error",
            "message": f"Account status: {user.account_status}.",
            "reason": user.status_reason or "",
        }), 403

    persist_interaction_event(user.id, "auth", "login_success", "/api/auth/login", {"email": user.email})
    access_token = create_access_token(identity=str(user.id))
    db.session.commit()
    return jsonify({
        "status": "success",
        "access_token": access_token,
        "user": serialize_user(user),
    }), 200


@main_bp.route("/auth/logout", methods=["POST"])
def logout():
    user = get_optional_authenticated_user()
    persist_interaction_event(user.id if user else None, "auth", "logout", "/api/auth/logout", {})
    db.session.commit()
    return jsonify({"status": "success"}), 200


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
        name=name,
        username=name,
        email=email,
        role="user",
        account_status="active",
    )
    set_user_password(new_user, password)
    db.session.add(new_user)
    db.session.flush()
    persist_interaction_event(new_user.id, "auth", "register", "/api/auth/register", {"email": email})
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
            expires_at=utc_now_naive() + timedelta(minutes=30),
            used=False,
        )
        db.session.add(reset_entry)
        persist_interaction_event(user.id, "auth", "forgot_password", "/api/auth/forgot-password", {"email": email})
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

    if reset_entry.expires_at < utc_now_naive():
        return jsonify({"status": "error", "message": "Reset token has expired."}), 400

    user = db.session.get(User, reset_entry.user_id)
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    set_user_password(user, new_password)
    reset_entry.used = True
    persist_interaction_event(user.id, "auth", "reset_password", "/api/auth/reset-password", {})
    db.session.commit()

    return jsonify({"status": "success", "message": "Password updated successfully."}), 200


@main_bp.route("/auth/me", methods=["GET"])
@jwt_required()
def me():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404
    return jsonify({"status": "success", "user": serialize_user(user)}), 200


@main_bp.route("/profile/check-username", methods=["GET"])
@jwt_required()
def check_username():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    raw_handle = request.args.get("bip_username") or request.args.get("username") or ""
    normalized = normalize_bip_username(raw_handle)
    if not BIP_HANDLE_RE.match(normalized):
        return jsonify({"available": False, "normalized": normalized, "valid": False}), 200

    existing = User.query.filter(
        User.bip_username == normalized,
        User.id != user.id,
    ).first()
    return jsonify({"available": existing is None, "normalized": normalized, "valid": True}), 200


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
        current_password = data.get("current_password") or ""
        if current_password and not verify_user_password(user, current_password):
            return jsonify({"status": "error", "message": "Current password is incorrect."}), 400
        if not new_password or len(new_password) < 8 or new_password != confirm_password:
            return jsonify({"status": "error", "message": "Passwords do not match or are too short."}), 400
        set_user_password(user, new_password)
        persist_interaction_event(user.id, "profile", "password_updated", "/api/profile", {})
        db.session.commit()
        return jsonify({"status": "success", "message": "Password updated successfully!"}), 200

    new_name = (data.get("name") or "").strip()
    if new_name:
        user.name = new_name
        user.username = new_name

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
            parsed_birth = parse_iso_date(birth_date_str)
            if not parsed_birth:
                return jsonify({"status": "error", "message": "Invalid birth_date format."}), 400
            user.birth_date = parsed_birth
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
        photo_data_url = file_storage_to_data_url(photo, default_mime="image/jpeg")
        if photo_data_url:
            user.profile_photo = photo_data_url
    elif "profile_photo" in data:
        raw_photo = data.get("profile_photo")
        if raw_photo is None or str(raw_photo).strip() == "":
            user.profile_photo = None
        else:
            user.profile_photo = str(raw_photo).strip()

    persist_interaction_event(user.id, "profile", "profile_updated", "/api/profile", {"name": user.name})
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


@main_bp.route("/profile/password", methods=["POST", "PUT", "PATCH"])
@jwt_required()
def profile_password():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    data = request.get_json(silent=True) or request.form
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""
    confirm_password = data.get("confirm_password") or new_password

    if current_password and not verify_user_password(user, current_password):
        return jsonify({"status": "error", "message": "Current password is incorrect."}), 400

    if not new_password or len(new_password) < 8 or new_password != confirm_password:
        return jsonify({"status": "error", "message": "Invalid new password or confirmation mismatch."}), 400

    set_user_password(user, new_password)
    persist_interaction_event(user.id, "profile", "password_updated", "/api/profile/password", {})
    db.session.commit()
    return jsonify({"status": "success", "message": "Password updated successfully!"}), 200


@main_bp.route("/preferences/layout", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_layout_preferences():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    state = parse_json_safe(record.state_json, {})
    layout_pref = state.get("layout") if isinstance(state.get("layout"), dict) else {}

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        if "theme" in data:
            layout_pref["theme"] = data.get("theme")
            if data.get("theme"):
                user.theme_preference = str(data.get("theme"))
        if "accent" in data:
            layout_pref["accent"] = data.get("accent")
        if "radioStation" in data:
            layout_pref["radioStation"] = data.get("radioStation")
        if "radioClosed" in data:
            layout_pref["radioClosed"] = bool(data.get("radioClosed"))
        if "radioPlaying" in data:
            layout_pref["radioPlaying"] = bool(data.get("radioPlaying"))
        state["layout"] = layout_pref
        record.state_json = json.dumps(state)
        persist_interaction_event(user.id, "layout", "update_preferences", "/api/preferences/layout", layout_pref)
        db.session.commit()

    return jsonify({"status": "success", "preferences": layout_pref}), 200


@main_bp.route("/water", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_water_state():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    setting = WaterSetting.query.filter_by(user_id=user.id).first()
    if not setting:
        setting = WaterSetting(user_id=user.id, daily_goal_liters=2.5, reminders_json="[]")
        db.session.add(setting)
        db.session.flush()

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        if "daily_goal_liters" in data or "goal" in data:
            raw_goal = data.get("daily_goal_liters", data.get("goal"))
            try:
                setting.daily_goal_liters = float(raw_goal)
            except (TypeError, ValueError):
                return jsonify({"status": "error", "message": "Invalid daily goal."}), 400
        if "reminders" in data:
            setting.reminders_json = json.dumps(data.get("reminders") or [])
        persist_interaction_event(user.id, "water", "update_settings", "/api/water", {"goal": setting.daily_goal_liters})
        db.session.commit()

    logs = (
        WaterLog.query.filter_by(user_id=user.id)
        .order_by(WaterLog.log_date.desc(), WaterLog.id.desc())
        .all()
    )
    return jsonify({
        "status": "success",
        "daily_goal_liters": setting.daily_goal_liters,
        "reminders": parse_json_safe(setting.reminders_json, []),
        "logs": [serialize_water_log(item) for item in logs],
    }), 200


@main_bp.route("/water/log", methods=["GET", "POST"])
@jwt_required()
def log_water():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        logs = (
            WaterLog.query.filter_by(user_id=user.id)
            .order_by(WaterLog.log_date.desc(), WaterLog.id.desc())
            .all()
        )
        return jsonify({"status": "success", "logs": [serialize_water_log(item) for item in logs]}), 200

    data = request.get_json(silent=True) or {}
    amount_raw = data.get("amount", data.get("amount_liters"))
    try:
        amount_val = float(amount_raw)
    except (TypeError, ValueError):
        return jsonify({"status": "error", "message": "Invalid water amount."}), 400

    log_date_obj = parse_iso_date(data.get("date"), date.today())
    entry = WaterLog(
        user_id=user.id,
        log_date=log_date_obj,
        amount_liters=amount_val,
    )
    db.session.add(entry)
    db.session.flush()
    persist_interaction_event(user.id, "water", "log_water", "/api/water/log", {"amount": amount_val, "date": log_date_obj.isoformat()})
    db.session.commit()

    return jsonify({
        "status": "success",
        "log": serialize_water_log(entry),
        "amount": entry.amount_liters,
        "date": entry.log_date.isoformat(),
    }), 201


@main_bp.route("/water/log/<int:log_id>", methods=["DELETE"])
@jwt_required()
def delete_water_log(log_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    entry = db.session.get(WaterLog, log_id)
    if not entry:
        return jsonify({"status": "error", "message": "Log not found."}), 404
    if entry.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    db.session.delete(entry)
    persist_interaction_event(user.id, "water", "delete_water_log", f"/api/water/log/{log_id}", {"log_id": log_id})
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/sleep", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_sleep_state():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    setting = SleepSetting.query.filter_by(user_id=user.id).first()
    if not setting:
        setting = SleepSetting(user_id=user.id, target_hours=8.0, checkin_time="08:00", reminder_enabled=True)
        db.session.add(setting)
        db.session.flush()

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        if "target_hours" in data or "goal" in data:
            try:
                setting.target_hours = float(data.get("target_hours", data.get("goal")))
            except (TypeError, ValueError):
                return jsonify({"status": "error", "message": "Invalid sleep target hours."}), 400
        if "checkin_time" in data:
            setting.checkin_time = str(data.get("checkin_time") or "08:00").strip()
        if "reminder_enabled" in data:
            setting.reminder_enabled = bool(data.get("reminder_enabled"))
        persist_interaction_event(user.id, "sleep", "update_settings", "/api/sleep", {"target_hours": setting.target_hours})
        db.session.commit()

    logs = (
        SleepLog.query.filter_by(user_id=user.id)
        .order_by(SleepLog.log_date.desc(), SleepLog.id.desc())
        .all()
    )
    return jsonify({
        "status": "success",
        "target_hours": setting.target_hours,
        "checkin_time": setting.checkin_time,
        "reminder_enabled": setting.reminder_enabled,
        "logs": [serialize_sleep_log(item) for item in logs],
    }), 200


@main_bp.route("/sleep/logs", methods=["GET", "POST"])
@jwt_required()
def handle_sleep_logs():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        logs = (
            SleepLog.query.filter_by(user_id=user.id)
            .order_by(SleepLog.log_date.desc(), SleepLog.id.desc())
            .all()
        )
        return jsonify({"status": "success", "logs": [serialize_sleep_log(item) for item in logs]}), 200

    data = request.get_json(silent=True) or {}
    try:
        hours_val = float(data.get("hours"))
    except (TypeError, ValueError):
        return jsonify({"status": "error", "message": "Invalid hours value."}), 400

    try:
        quality_val = int(data.get("quality", 3))
    except (TypeError, ValueError):
        quality_val = 3

    log_date_obj = parse_iso_date(data.get("date"), date.today())
    notes_val = (data.get("notes") or "").strip()

    entry = SleepLog(
        user_id=user.id,
        log_date=log_date_obj,
        hours=hours_val,
        quality=quality_val,
        notes=notes_val,
    )
    db.session.add(entry)
    db.session.flush()
    persist_interaction_event(user.id, "sleep", "create_sleep_log", "/api/sleep/logs", {"hours": hours_val, "date": log_date_obj.isoformat()})
    db.session.commit()
    return jsonify({"status": "success", "log": serialize_sleep_log(entry)}), 201


@main_bp.route("/sleep/logs/<int:log_id>", methods=["PUT", "PATCH", "DELETE"])
@jwt_required()
def manage_sleep_log(log_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    entry = db.session.get(SleepLog, log_id)
    if not entry:
        return jsonify({"status": "error", "message": "Sleep log not found."}), 404
    if entry.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    if request.method == "DELETE":
        db.session.delete(entry)
        persist_interaction_event(user.id, "sleep", "delete_sleep_log", f"/api/sleep/logs/{log_id}", {"log_id": log_id})
        db.session.commit()
        return jsonify({"status": "success"}), 200

    data = request.get_json(silent=True) or {}
    if "date" in data:
        parsed = parse_iso_date(data.get("date"))
        if parsed:
            entry.log_date = parsed
    if "hours" in data:
        try:
            entry.hours = float(data.get("hours"))
        except (TypeError, ValueError):
            return jsonify({"status": "error", "message": "Invalid hours value."}), 400
    if "quality" in data:
        try:
            entry.quality = int(data.get("quality"))
        except (TypeError, ValueError):
            pass
    if "notes" in data:
        entry.notes = (data.get("notes") or "").strip()

    persist_interaction_event(user.id, "sleep", "update_sleep_log", f"/api/sleep/logs/{log_id}", {"log_id": log_id})
    db.session.commit()
    return jsonify({"status": "success", "log": serialize_sleep_log(entry)}), 200


@main_bp.route("/workout/config", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_workout_config():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    state = parse_json_safe(record.state_json, {})
    workout_cfg = state.get("workout_config") if isinstance(state.get("workout_config"), dict) else {}

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        workout_cfg.update(data)
        state["workout_config"] = workout_cfg
        record.state_json = json.dumps(state)

        routines_list = data.get("routines")
        if isinstance(routines_list, list):
            WorkoutRoutine.query.filter_by(user_id=user.id).delete()
            for idx, item in enumerate(routines_list):
                if not isinstance(item, dict):
                    continue
                r_name = (item.get("name") or f"Workout {idx + 1}").strip()
                r_level = str(data.get("presetLevel") or data.get("mode") or "custom").strip()
                r_ex = item.get("selections") if isinstance(item.get("selections"), list) else []
                routine = WorkoutRoutine(
                    user_id=user.id,
                    client_id=str(item.get("id") or f"routine_{idx + 1}"),
                    name=r_name,
                    level=r_level,
                    exercises_json=json.dumps(r_ex),
                )
                db.session.add(routine)

        persist_interaction_event(user.id, "workout", "save_config", "/api/workout/config", {"mode": data.get("mode", "")})
        db.session.commit()

    return jsonify({"status": "success", "config": workout_cfg}), 200


@main_bp.route("/workout/logs", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_workout_logs_state():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    state = parse_json_safe(record.state_json, {})
    muscle_logs = state.get("muscleLogs") if isinstance(state.get("muscleLogs"), dict) else {}
    prs = state.get("prs") if isinstance(state.get("prs"), dict) else {}

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        if isinstance(data.get("muscleLogs"), dict):
            muscle_logs = data.get("muscleLogs")
            state["muscleLogs"] = muscle_logs
        if isinstance(data.get("prs"), dict):
            prs = data.get("prs")
            state["prs"] = prs
        record.state_json = json.dumps(state)
        persist_interaction_event(user.id, "workout", "update_logs", "/api/workout/logs", {})
        db.session.commit()

    return jsonify({
        "status": "success",
        "muscleLogs": muscle_logs,
        "prs": prs,
    }), 200


@main_bp.route("/workout/logs/<string:date_str>", methods=["DELETE"])
@jwt_required()
def delete_workout_logs_by_date(date_str):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    state = parse_json_safe(record.state_json, {})
    muscle_logs = state.get("muscleLogs") if isinstance(state.get("muscleLogs"), dict) else {}
    for mg in list(muscle_logs.keys()):
        if isinstance(muscle_logs[mg], list):
            muscle_logs[mg] = [entry for entry in muscle_logs[mg] if entry.get("date") != date_str]
    state["muscleLogs"] = muscle_logs
    record.state_json = json.dumps(state)
    persist_interaction_event(user.id, "workout", "delete_logs_by_date", f"/api/workout/logs/{date_str}", {"date": date_str})
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/workout/media", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_workout_media():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    state = parse_json_safe(record.state_json, {})
    media_map = state.get("exerciseMedia") if isinstance(state.get("exerciseMedia"), dict) else {}

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        if isinstance(data.get("exerciseMedia"), dict):
            media_map = data.get("exerciseMedia")
        elif data.get("exerciseName"):
            ex_name = str(data.get("exerciseName")).strip()
            media_map[ex_name] = {"photo": data.get("photo", "")}
        state["exerciseMedia"] = media_map
        record.state_json = json.dumps(state)
        persist_interaction_event(user.id, "workout", "save_media", "/api/workout/media", {"exercise": data.get("exerciseName", "")})
        db.session.commit()

    return jsonify({"status": "success", "exerciseMedia": media_map}), 200


@main_bp.route("/workouts/routines", methods=["GET", "POST"])
@jwt_required()
def handle_workout_routines():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        routines = WorkoutRoutine.query.filter_by(user_id=user.id).order_by(WorkoutRoutine.id.asc()).all()
        return jsonify({"status": "success", "routines": [serialize_routine(r) for r in routines]}), 200

    data = request.get_json(silent=True) or {}
    client_id = str(data.get("client_id") or data.get("id") or secrets.token_hex(8))
    name = (data.get("name") or "").strip()
    level = (data.get("level") or "custom").strip()
    exercises = data.get("exercises") if isinstance(data.get("exercises"), list) else []

    if not name:
        return jsonify({"status": "error", "message": "Routine name is required."}), 400

    routine = WorkoutRoutine.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not routine:
        routine = WorkoutRoutine(user_id=user.id, client_id=client_id)
        db.session.add(routine)

    routine.name = name
    routine.level = level
    routine.exercises_json = json.dumps(exercises)
    persist_interaction_event(user.id, "workout", "save_routine", "/api/workouts/routines", {"name": name})
    db.session.commit()
    return jsonify({"status": "success", "routine": serialize_routine(routine)}), 201


@main_bp.route("/workouts/routines/<string:client_id>", methods=["PUT", "PATCH", "DELETE"])
@jwt_required()
def manage_workout_routine(client_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    routine = WorkoutRoutine.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not routine and client_id.isdigit():
        routine = db.session.get(WorkoutRoutine, int(client_id))

    if not routine:
        return jsonify({"status": "error", "message": "Routine not found."}), 404
    if routine.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    if request.method == "DELETE":
        db.session.delete(routine)
        persist_interaction_event(user.id, "workout", "delete_routine", f"/api/workouts/routines/{client_id}", {"client_id": client_id})
        db.session.commit()
        return jsonify({"status": "success"}), 200

    data = request.get_json(silent=True) or {}
    if "name" in data and (data.get("name") or "").strip():
        routine.name = (data.get("name") or "").strip()
    if "level" in data and (data.get("level") or "").strip():
        routine.level = (data.get("level") or "").strip()
    if "exercises" in data and isinstance(data.get("exercises"), list):
        routine.exercises_json = json.dumps(data.get("exercises"))

    persist_interaction_event(user.id, "workout", "update_routine", f"/api/workouts/routines/{client_id}", {"client_id": client_id})
    db.session.commit()
    return jsonify({"status": "success", "routine": serialize_routine(routine)}), 200


@main_bp.route("/workouts/sessions", methods=["GET", "POST"])
@jwt_required()
def handle_workout_sessions():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        sessions = (
            WorkoutSession.query.filter_by(user_id=user.id)
            .order_by(WorkoutSession.completed_at.desc(), WorkoutSession.id.desc())
            .all()
        )
        return jsonify({"status": "success", "sessions": [serialize_workout_session(s) for s in sessions]}), 200

    data = request.get_json(silent=True) or {}
    client_id = str(data.get("client_id") or data.get("id") or secrets.token_hex(8))
    routine_name = (data.get("routine_name") or data.get("routineName") or "").strip()
    try:
        duration_seconds = int(data.get("duration_seconds", data.get("duration", 0)) or 0)
    except (TypeError, ValueError):
        duration_seconds = 0
    try:
        total_volume_kg = float(data.get("total_volume_kg", data.get("volume", 0.0)) or 0.0)
    except (TypeError, ValueError):
        total_volume_kg = 0.0

    completed_at_raw = data.get("completed_at") or data.get("date")
    completed_at_dt = utc_now_naive()
    if completed_at_raw:
        try:
            completed_at_dt = datetime.fromisoformat(str(completed_at_raw).replace("Z", "+00:00")).replace(tzinfo=None)
        except ValueError:
            parsed_d = parse_iso_date(completed_at_raw)
            if parsed_d:
                completed_at_dt = datetime.combine(parsed_d, datetime.min.time())

    session = WorkoutSession.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not session:
        session = WorkoutSession(user_id=user.id, client_id=client_id)
        db.session.add(session)

    session.routine_name = routine_name
    session.duration_seconds = duration_seconds
    session.total_volume_kg = total_volume_kg
    session.completed_at = completed_at_dt
    session.payload_json = json.dumps(data)
    persist_interaction_event(user.id, "workout", "save_session", "/api/workouts/sessions", {"routine_name": routine_name, "duration_seconds": duration_seconds})
    db.session.commit()
    return jsonify({"status": "success", "session": serialize_workout_session(session)}), 201


@main_bp.route("/workouts/sessions/<string:client_id>", methods=["DELETE"])
@jwt_required()
def delete_workout_session(client_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    session = WorkoutSession.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not session and client_id.isdigit():
        session = db.session.get(WorkoutSession, int(client_id))

    if not session:
        return jsonify({"status": "error", "message": "Session not found."}), 404
    if session.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    db.session.delete(session)
    persist_interaction_event(user.id, "workout", "delete_session", f"/api/workouts/sessions/{client_id}", {"client_id": client_id})
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/progress", methods=["GET", "POST"])
@jwt_required()
def handle_progress_entries():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        entries = (
            ProgressEntry.query.filter_by(user_id=user.id)
            .order_by(ProgressEntry.entry_date.desc(), ProgressEntry.id.desc())
            .all()
        )
        return jsonify({"status": "success", "entries": [serialize_progress_entry(e) for e in entries]}), 200

    data = request.get_json(silent=True) or {}
    client_id = str(data.get("client_id") or data.get("id") or secrets.token_hex(8))
    entry_date_obj = parse_iso_date(data.get("date") or data.get("entry_date"), date.today())

    weight_val = None
    if data.get("weight_kg") is not None and str(data.get("weight_kg")).strip() != "":
        try:
            weight_val = float(str(data.get("weight_kg")).replace(",", "."))
        except ValueError:
            return jsonify({"status": "error", "message": "Invalid weight_kg."}), 400

    body_fat_val = None
    if data.get("body_fat_pct") is not None and str(data.get("body_fat_pct")).strip() != "":
        try:
            body_fat_val = float(str(data.get("body_fat_pct")).replace(",", "."))
        except ValueError:
            return jsonify({"status": "error", "message": "Invalid body_fat_pct."}), 400

    measurements = data.get("measurements") if isinstance(data.get("measurements"), dict) else {}
    notes_val = (data.get("notes") or "").strip()

    entry = ProgressEntry.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not entry:
        entry = ProgressEntry(user_id=user.id, client_id=client_id)
        db.session.add(entry)

    entry.entry_date = entry_date_obj
    entry.weight_kg = weight_val
    entry.body_fat_pct = body_fat_val
    entry.measurements_json = json.dumps(measurements)
    entry.notes = notes_val
    persist_interaction_event(user.id, "progress", "save_entry", "/api/progress", {"date": entry_date_obj.isoformat()})
    db.session.commit()
    return jsonify({"status": "success", "entry": serialize_progress_entry(entry)}), 201


@main_bp.route("/progress/<string:client_id>", methods=["PUT", "PATCH", "DELETE"])
@jwt_required()
def manage_progress_entry(client_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    entry = ProgressEntry.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not entry and client_id.isdigit():
        entry = db.session.get(ProgressEntry, int(client_id))

    if not entry:
        return jsonify({"status": "error", "message": "Progress entry not found."}), 404
    if entry.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    if request.method == "DELETE":
        db.session.delete(entry)
        persist_interaction_event(user.id, "progress", "delete_entry", f"/api/progress/{client_id}", {"client_id": client_id})
        db.session.commit()
        return jsonify({"status": "success"}), 200

    data = request.get_json(silent=True) or {}
    if "date" in data or "entry_date" in data:
        parsed = parse_iso_date(data.get("date") or data.get("entry_date"))
        if parsed:
            entry.entry_date = parsed
    if "weight_kg" in data:
        raw_w = str(data.get("weight_kg") or "").replace(",", ".").strip()
        entry.weight_kg = float(raw_w) if raw_w else None
    if "body_fat_pct" in data:
        raw_bf = str(data.get("body_fat_pct") or "").replace(",", ".").strip()
        entry.body_fat_pct = float(raw_bf) if raw_bf else None
    if "measurements" in data and isinstance(data.get("measurements"), dict):
        entry.measurements_json = json.dumps(data.get("measurements"))
    if "notes" in data:
        entry.notes = (data.get("notes") or "").strip()

    persist_interaction_event(user.id, "progress", "update_entry", f"/api/progress/{client_id}", {"client_id": client_id})
    db.session.commit()
    return jsonify({"status": "success", "entry": serialize_progress_entry(entry)}), 200


@main_bp.route("/playlist", methods=["GET", "POST", "PUT"])
@jwt_required()
def handle_playlist():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    if request.method == "GET":
        tracks = (
            PlaylistTrack.query.filter_by(user_id=user.id)
            .order_by(PlaylistTrack.sort_order.asc(), PlaylistTrack.id.asc())
            .all()
        )
        return jsonify({"status": "success", "tracks": [serialize_playlist_track(t) for t in tracks]}), 200

    data = request.get_json(silent=True) or {}
    if request.method == "PUT" and isinstance(data.get("tracks"), list):
        PlaylistTrack.query.filter_by(user_id=user.id).delete()
        for idx, item in enumerate(data.get("tracks")):
            title = (item.get("title") or "").strip()
            url = (item.get("url") or "").strip()
            if not title or not url:
                continue
            track = PlaylistTrack(
                user_id=user.id,
                client_id=str(item.get("client_id") or item.get("id") or secrets.token_hex(8)),
                title=title,
                url=url,
                category=(item.get("category") or "").strip(),
                sort_order=idx,
            )
            db.session.add(track)
        persist_interaction_event(user.id, "playlist", "replace_tracks", "/api/playlist", {"count": len(data.get("tracks"))})
        db.session.commit()
        tracks = (
            PlaylistTrack.query.filter_by(user_id=user.id)
            .order_by(PlaylistTrack.sort_order.asc(), PlaylistTrack.id.asc())
            .all()
        )
        return jsonify({"status": "success", "tracks": [serialize_playlist_track(t) for t in tracks]}), 200

    title = (data.get("title") or "").strip()
    url = (data.get("url") or "").strip()
    if not title or not url:
        return jsonify({"status": "error", "message": "Title and URL are required."}), 400

    count = PlaylistTrack.query.filter_by(user_id=user.id).count()
    track = PlaylistTrack(
        user_id=user.id,
        client_id=str(data.get("client_id") or data.get("id") or secrets.token_hex(8)),
        title=title,
        url=url,
        category=(data.get("category") or "").strip(),
        sort_order=count,
    )
    db.session.add(track)
    persist_interaction_event(user.id, "playlist", "add_track", "/api/playlist", {"title": title})
    db.session.commit()
    return jsonify({"status": "success", "track": serialize_playlist_track(track)}), 201


@main_bp.route("/playlist/<string:client_id>", methods=["PUT", "PATCH", "DELETE"])
@jwt_required()
def manage_playlist_track(client_id):
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    track = PlaylistTrack.query.filter_by(user_id=user.id, client_id=client_id).first()
    if not track and client_id.isdigit():
        track = db.session.get(PlaylistTrack, int(client_id))

    if not track:
        return jsonify({"status": "error", "message": "Track not found."}), 404
    if track.user_id != user.id and user.role != "admin":
        return jsonify({"status": "error", "message": "Forbidden"}), 403

    if request.method == "DELETE":
        db.session.delete(track)
        persist_interaction_event(user.id, "playlist", "delete_track", f"/api/playlist/{client_id}", {"client_id": client_id})
        db.session.commit()
        return jsonify({"status": "success"}), 200

    data = request.get_json(silent=True) or {}
    if "title" in data and (data.get("title") or "").strip():
        track.title = (data.get("title") or "").strip()
    if "url" in data and (data.get("url") or "").strip():
        track.url = (data.get("url") or "").strip()
    if "category" in data:
        track.category = (data.get("category") or "").strip()
    if "sort_order" in data:
        try:
            track.sort_order = int(data.get("sort_order"))
        except (TypeError, ValueError):
            pass

    persist_interaction_event(user.id, "playlist", "update_track", f"/api/playlist/{client_id}", {"client_id": client_id})
    db.session.commit()
    return jsonify({"status": "success", "track": serialize_playlist_track(track)}), 200


@main_bp.route("/app-state", methods=["GET", "PUT", "PATCH"])
@jwt_required()
def handle_app_state():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    record = UserAppState.query.filter_by(user_id=user.id).first()
    if not record:
        record = UserAppState(user_id=user.id, state_json="{}")
        db.session.add(record)
        db.session.flush()

    if request.method in ("PUT", "PATCH"):
        data = request.get_json(silent=True) or {}
        incoming_state = data.get("state") if isinstance(data.get("state"), dict) else data
        current_state = parse_json_safe(record.state_json, {})
        current_state.update(incoming_state)
        record.state_json = json.dumps(current_state)
        persist_interaction_event(user.id, "app_state", "update_state", "/api/app-state", {"keys": list(incoming_state.keys())})
        db.session.commit()

    return jsonify({
        "status": "success",
        "state": parse_json_safe(record.state_json, {}),
    }), 200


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
        target = db.session.get(User, row.blocked_id)
        if target:
            blocked_users_list.append({
                "id": target.id,
                "username": get_bip_handle(target),
            })

    blocked_by_users_list = []
    for row in blocked_me:
        other = db.session.get(User, row.blocker_id)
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
            target_user = db.session.get(User, int(blocked_user_id))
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
        persist_interaction_event(user.id, "bip", "block_user", "/api/bip/users/block", {"blocked_user_id": target_user.id})
        db.session.commit()

    return jsonify({
        "status": "success",
        "blocked_user": {
            "id": target_user.id,
            "username": get_bip_handle(target_user),
        },
    }), 200


@main_bp.route("/bip/users/unblock", methods=["POST"])
@jwt_required()
def unblock_bip_user():
    user = get_authenticated_user()
    if not user:
        return jsonify({"status": "error", "message": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    blocked_user_id = data.get("blocked_user_id")
    blocked_username = (data.get("blocked_username") or "").strip()

    target_user = None
    if blocked_user_id is not None:
        try:
            target_user = db.session.get(User, int(blocked_user_id))
        except (ValueError, TypeError):
            target_user = None

    if not target_user and blocked_username:
        target_user = resolve_user_by_identifier(blocked_username)

    if not target_user:
        return jsonify({"status": "error", "message": "Target user not found."}), 404

    UserBlock.query.filter_by(
        blocker_id=user.id,
        blocked_id=target_user.id,
    ).delete()
    persist_interaction_event(user.id, "bip", "unblock_user", "/api/bip/users/unblock", {"blocked_user_id": target_user.id})
    db.session.commit()

    return jsonify({"status": "success"}), 200


@main_bp.route("/bip/posts", methods=["GET", "POST"])
@jwt_required()
def handle_bip_posts():
    user = get_authenticated_user()
    user_handle = get_bip_handle(user)

    if request.method == "POST":
        media_file = request.files.get("media_file")
        json_data = request.get_json(silent=True) or {}

        if media_file and media_file.filename != "":
            media_url = file_storage_to_data_url(media_file)
            is_video = bool(media_file.mimetype and media_file.mimetype.startswith("video/"))
            caption = request.form.get("caption", "")
            music = request.form.get("music", "")
            music_preview_url = request.form.get("music_preview_url", "")
            is_muted = request.form.get("is_muted") == "true"
        else:
            media_url = (json_data.get("media_url") or request.form.get("media_url") or "").strip()
            is_video = bool(json_data.get("is_video", False))
            caption = json_data.get("caption", request.form.get("caption", ""))
            music = json_data.get("music", request.form.get("music", ""))
            music_preview_url = json_data.get("music_preview_url", request.form.get("music_preview_url", ""))
            is_muted = bool(json_data.get("is_muted", request.form.get("is_muted") == "true"))

        if not media_url:
            return jsonify({"status": "error", "message": "No media file provided"}), 400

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
        db.session.flush()
        persist_interaction_event(user.id if user else None, "bip", "create_post", "/api/bip/posts", {"post_id": new_post.id})
        db.session.commit()
        return jsonify({"status": "success", "post": new_post.to_dict()}), 201

    blocked_ids = get_bilateral_blocked_user_ids(user.id if user else None)
    posts = (
        Post.query.filter_by(is_deleted=False)
        .order_by(Post.created_at.desc(), Post.id.desc())
        .all()
    )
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
    post.deleted_at = utc_now_naive()
    post.deleted_by_id = user.id if user else None
    post.deletion_reason = reason
    persist_interaction_event(user.id if user else None, "bip", "delete_post", f"/api/bip/posts/{post_id}", {"post_id": post_id})
    db.session.commit()
    return jsonify({"status": "success"}), 200


@main_bp.route("/bip/stories", methods=["GET", "POST"])
@jwt_required()
def handle_bip_stories():
    user = get_authenticated_user()
    user_handle = get_bip_handle(user)

    if request.method == "POST":
        media_file = request.files.get("media_file")
        json_data = request.get_json(silent=True) or {}

        if media_file and media_file.filename != "":
            media_url = file_storage_to_data_url(media_file)
            is_video = bool(media_file.mimetype and media_file.mimetype.startswith("video/"))
            caption = request.form.get("caption", "")
            music = request.form.get("music", "")
            music_preview_url = request.form.get("music_preview_url", "")
            is_muted = request.form.get("is_muted") == "true"
        else:
            media_url = (json_data.get("media_url") or request.form.get("media_url") or "").strip()
            is_video = bool(json_data.get("is_video", False))
            caption = json_data.get("caption", request.form.get("caption", ""))
            music = json_data.get("music", request.form.get("music", ""))
            music_preview_url = json_data.get("music_preview_url", request.form.get("music_preview_url", ""))
            is_muted = bool(json_data.get("is_muted", request.form.get("is_muted") == "true"))

        if not media_url:
            return jsonify({"status": "error", "message": "No media file provided"}), 400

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
        db.session.flush()
        persist_interaction_event(user.id if user else None, "bip", "create_story", "/api/bip/stories", {"story_id": new_story.id})
        db.session.commit()
        return jsonify({"status": "success", "story": new_story.to_dict()}), 201

    blocked_ids = get_bilateral_blocked_user_ids(user.id if user else None)
    stories = (
        Story.query.filter_by(is_deleted=False)
        .order_by(Story.created_at.desc(), Story.id.desc())
        .all()
    )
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
    story.deleted_at = utc_now_naive()
    story.deleted_by_id = user.id if user else None
    story.deletion_reason = reason
    persist_interaction_event(user.id if user else None, "bip", "delete_story", f"/api/bip/stories/{story_id}", {"story_id": story_id})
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
    persist_interaction_event(user.id, "reports", "create_report", "/api/reports", {"report_id": report.id, "target_type": target_type})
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
        db.session.flush()
        persist_interaction_event(user.id, "notifications", "create_notification", "/api/notifications", {"notification_id": notif.id})
        db.session.commit()
        return jsonify({"status": "success", "notification": serialize_notification(notif)}), 201

    if user.role == "admin":
        items = (
            UserNotification.query.filter(
                (UserNotification.recipient_id == user.id)
                | (UserNotification.sender_id == user.id)
                | (UserNotification.recipient_id.is_(None))
            )
            .order_by(UserNotification.created_at.desc(), UserNotification.id.desc())
            .all()
        )
    else:
        items = (
            UserNotification.query.filter(
                (UserNotification.recipient_id == user.id) | (UserNotification.sender_id == user.id)
            )
            .order_by(UserNotification.created_at.desc(), UserNotification.id.desc())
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
    persist_interaction_event(user.id, "notifications", "mark_read", f"/api/notifications/{notif_id}/read", {"notif_id": notif_id})
    db.session.commit()
    return jsonify({"status": "success", "notification": serialize_notification(notif)}), 200


@main_bp.route("/admin/reports", methods=["GET"])
@jwt_required()
def admin_list_reports():
    admin, err = require_admin()
    if err:
        return err

    reports = ContentReport.query.order_by(ContentReport.created_at.desc(), ContentReport.id.desc()).all()
    result = []
    for rep in reports:
        item_data = serialize_report(rep)
        if rep.target_type == "post":
            target = db.session.get(Post, rep.target_id)
            item_data["target"] = target.to_dict() if target else None
        elif rep.target_type == "story":
            target = db.session.get(Story, rep.target_id)
            item_data["target"] = target.to_dict() if target else None
        elif rep.target_type == "user":
            target = db.session.get(User, rep.target_id)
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
            post = db.session.get(Post, report.target_id)
            if post:
                author_id = post.user_id
                post.is_deleted = True
                post.deleted_at = utc_now_naive()
                post.deleted_by_id = admin.id
                post.deletion_reason = reason
            log_admin_action(admin.id, "delete_post", "post", report.target_id, reason)
        elif report.target_type == "story":
            story = db.session.get(Story, report.target_id)
            if story:
                author_id = story.user_id
                story.is_deleted = True
                story.deleted_at = utc_now_naive()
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
    report.resolved_at = utc_now_naive()
    persist_interaction_event(admin.id, "admin", "resolve_report", f"/api/admin/reports/{report_id}/resolve", {"report_id": report_id, "decision": decision})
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

    recipient = db.session.get(User, recipient_id_int)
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
    persist_interaction_event(admin.id, "admin", "reply_notification", "/api/admin/notifications/reply", {"recipient_id": recipient.id})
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
    target_user.status_updated_at = utc_now_naive()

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
    persist_interaction_event(admin.id, "admin", "update_user_status", f"/api/admin/users/{user_id}/status", {"target_user_id": user_id, "status": status})
    db.session.commit()

    return jsonify({"status": "success", "user": serialize_user(target_user)}), 200