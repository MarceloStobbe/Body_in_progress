import json
import os
from datetime import datetime
from backend import create_app, db

app = create_app()

app.secret_key = os.environ.get("SECRET_KEY", "body-in-progress-elite-secure-key")


def _is_production_runtime():
    if os.environ.get("STORAGE_MODE", "").strip().lower() == "neon":
        return True
    if os.environ.get("STORAGE_MODE", "").strip().lower() == "local":
        return False
    return bool(
        os.environ.get("RENDER")
        or os.environ.get("RENDER_EXTERNAL_URL")
        or os.environ.get("FLASK_ENV", "").strip().lower() == "production"
    )


def _record_startup_event():
    try:
        from backend.models import UserInteractionLog

        entry = UserInteractionLog(
            user_id=None,
            source="run.py",
            event_type="server_start",
            path="/",
            details_json=json.dumps({
                "target": "neon" if _is_production_runtime() else "local",
                "port": int(os.environ.get("PORT", 5000)),
            }),
            occurred_at=datetime.utcnow(),
        )
        db.session.add(entry)
        db.session.commit()
    except Exception:
        db.session.rollback()


if __name__ == "__main__":
    with app.app_context():
        db.create_all()
        _record_startup_event()

    is_prod = _is_production_runtime()
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=not is_prod, host="0.0.0.0", port=port)