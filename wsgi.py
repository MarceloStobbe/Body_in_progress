import json
import os
from datetime import datetime, timezone
from backend import create_app, db

app = create_app()


def _is_production_runtime():
    mode = os.environ.get("STORAGE_MODE", "").strip().lower()
    if mode == "neon":
        return True
    if mode == "local":
        return False
    return bool(
        os.environ.get("RENDER")
        or os.environ.get("RENDER_EXTERNAL_URL")
        or os.environ.get("FLASK_ENV", "").strip().lower() == "production"
    )


def _record_wsgi_boot():
    try:
        from backend.models import UserInteractionLog

        with app.app_context():
            entry = UserInteractionLog(
                user_id=None,
                source="wsgi.py",
                event_type="wsgi_boot",
                path="/",
                details_json=json.dumps({
                    "target": "neon" if _is_production_runtime() else "local",
                }),
                occurred_at=datetime.now(timezone.utc).replace(tzinfo=None),
            )
            db.session.add(entry)
            db.session.commit()
    except Exception:
        try:
            db.session.rollback()
        except Exception:
            pass


_record_wsgi_boot()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))