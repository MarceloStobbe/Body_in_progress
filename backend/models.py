from datetime import datetime
from backend import db


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=True)
    username = db.Column(db.String(80), nullable=False)
    bip_username = db.Column(db.String(30), unique=True, nullable=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="user")
    account_status = db.Column(db.String(20), nullable=False, default="active")
    status_reason = db.Column(db.Text, nullable=True)
    status_updated_at = db.Column(db.DateTime, nullable=True)
    profile_photo = db.Column(db.Text, nullable=True)
    birth_date = db.Column(db.Date, nullable=True)
    height = db.Column(db.Float, nullable=True)
    theme_preference = db.Column(db.String(30), nullable=False, default="gold")
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class PasswordResetToken(db.Model):
    __tablename__ = "password_reset_tokens"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    token = db.Column(db.String(128), unique=True, nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    used = db.Column(db.Boolean, nullable=False, default=False)


class UserBlock(db.Model):
    __tablename__ = "user_blocks"
    __table_args__ = (
        db.UniqueConstraint("blocker_id", "blocked_id", name="uq_user_block_pair"),
    )

    id = db.Column(db.Integer, primary_key=True)
    blocker_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    blocked_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "blocker_id": self.blocker_id,
            "blocked_id": self.blocked_id,
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M:%S"),
        }


class Post(db.Model):
    __tablename__ = "posts"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    author_name = db.Column(db.String(80), nullable=False)
    media_url = db.Column(db.Text, nullable=False)
    is_video = db.Column(db.Boolean, nullable=False, default=False)
    caption = db.Column(db.Text, nullable=True)
    music = db.Column(db.String(255), nullable=True)
    music_preview_url = db.Column(db.Text, nullable=True)
    is_muted = db.Column(db.Boolean, nullable=False, default=False)
    is_deleted = db.Column(db.Boolean, nullable=False, default=False)
    deleted_at = db.Column(db.DateTime, nullable=True)
    deleted_by_id = db.Column(db.Integer, nullable=True)
    deletion_reason = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "author_name": self.author_name,
            "media_url": self.media_url,
            "is_video": self.is_video,
            "caption": self.caption or "",
            "music": self.music or "",
            "music_preview_url": self.music_preview_url or "",
            "is_muted": self.is_muted,
            "is_deleted": self.is_deleted,
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M:%S"),
        }


class Story(db.Model):
    __tablename__ = "stories"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    author_name = db.Column(db.String(80), nullable=False)
    media_url = db.Column(db.Text, nullable=False)
    is_video = db.Column(db.Boolean, nullable=False, default=False)
    caption = db.Column(db.Text, nullable=True)
    music = db.Column(db.String(255), nullable=True)
    music_preview_url = db.Column(db.Text, nullable=True)
    is_muted = db.Column(db.Boolean, nullable=False, default=False)
    is_deleted = db.Column(db.Boolean, nullable=False, default=False)
    deleted_at = db.Column(db.DateTime, nullable=True)
    deleted_by_id = db.Column(db.Integer, nullable=True)
    deletion_reason = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "author_name": self.author_name,
            "media_url": self.media_url,
            "is_video": self.is_video,
            "caption": self.caption or "",
            "music": self.music or "",
            "music_preview_url": self.music_preview_url or "",
            "is_muted": self.is_muted,
            "is_deleted": self.is_deleted,
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M:%S"),
        }


class ContentReport(db.Model):
    __tablename__ = "content_reports"

    id = db.Column(db.Integer, primary_key=True)
    reporter_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    target_type = db.Column(db.String(20), nullable=False)
    target_id = db.Column(db.Integer, nullable=False)
    reason = db.Column(db.String(255), nullable=False)
    details = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(20), nullable=False, default="open")
    admin_notes = db.Column(db.Text, nullable=True)
    resolved_by_id = db.Column(db.Integer, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    resolved_at = db.Column(db.DateTime, nullable=True)


class UserNotification(db.Model):
    __tablename__ = "user_notifications"

    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, nullable=True)
    recipient_id = db.Column(db.Integer, nullable=True)
    parent_id = db.Column(db.Integer, nullable=True)
    category = db.Column(db.String(30), nullable=False, default="general")
    subject = db.Column(db.String(255), nullable=True)
    message = db.Column(db.Text, nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class AdminAuditLog(db.Model):
    __tablename__ = "admin_audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    admin_id = db.Column(db.Integer, nullable=False)
    action = db.Column(db.String(50), nullable=False)
    target_type = db.Column(db.String(20), nullable=False)
    target_id = db.Column(db.Integer, nullable=False)
    reason = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class WaterSetting(db.Model):
    __tablename__ = "water_settings"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
    daily_goal_liters = db.Column(db.Float, nullable=False, default=2.5)
    reminders_json = db.Column(db.Text, nullable=False, default="[]")
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class WaterLog(db.Model):
    __tablename__ = "water_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    log_date = db.Column(db.Date, nullable=False)
    amount_liters = db.Column(db.Float, nullable=False)
    logged_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class SleepSetting(db.Model):
    __tablename__ = "sleep_settings"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
    target_hours = db.Column(db.Float, nullable=False, default=8.0)
    checkin_time = db.Column(db.String(10), nullable=False, default="08:00")
    reminder_enabled = db.Column(db.Boolean, nullable=False, default=True)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class SleepLog(db.Model):
    __tablename__ = "sleep_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    log_date = db.Column(db.Date, nullable=False)
    hours = db.Column(db.Float, nullable=False)
    quality = db.Column(db.Integer, nullable=False, default=3)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class WorkoutRoutine(db.Model):
    __tablename__ = "workout_routines"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    client_id = db.Column(db.String(80), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    level = db.Column(db.String(30), nullable=False, default="custom")
    exercises_json = db.Column(db.Text, nullable=False, default="[]")
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class WorkoutSession(db.Model):
    __tablename__ = "workout_sessions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    client_id = db.Column(db.String(80), nullable=False)
    routine_name = db.Column(db.String(120), nullable=True)
    duration_seconds = db.Column(db.Integer, nullable=False, default=0)
    total_volume_kg = db.Column(db.Float, nullable=False, default=0.0)
    completed_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    payload_json = db.Column(db.Text, nullable=False, default="{}")


class ProgressEntry(db.Model):
    __tablename__ = "progress_entries"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    client_id = db.Column(db.String(80), nullable=False)
    entry_date = db.Column(db.Date, nullable=False)
    weight_kg = db.Column(db.Float, nullable=True)
    body_fat_pct = db.Column(db.Float, nullable=True)
    measurements_json = db.Column(db.Text, nullable=False, default="{}")
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class PlaylistTrack(db.Model):
    __tablename__ = "playlist_tracks"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    client_id = db.Column(db.String(80), nullable=False)
    title = db.Column(db.String(160), nullable=False)
    url = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(60), nullable=True)
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class UserAppState(db.Model):
    __tablename__ = "user_app_states"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
    state_json = db.Column(db.Text, nullable=False, default="{}")
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )


class UserInteractionLog(db.Model):
    __tablename__ = "user_interaction_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    source = db.Column(db.String(60), nullable=False, default="frontend")
    event_type = db.Column(db.String(80), nullable=False, default="click")
    path = db.Column(db.String(255), nullable=True)
    details_json = db.Column(db.Text, nullable=False, default="{}")
    occurred_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "source": self.source,
            "event_type": self.event_type,
            "path": self.path or "",
            "details_json": self.details_json or "{}",
            "occurred_at": self.occurred_at.strftime("%Y-%m-%d %H:%M:%S"),
        }