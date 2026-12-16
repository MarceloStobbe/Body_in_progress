import os
from flask import Flask, g, request, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect, text

db = SQLAlchemy()
jwt = JWTManager()
cors = CORS()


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


def _resolve_database_uri():
    database_url = (os.environ.get("DATABASE_URL") or "").strip()

    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql://", 1)

    if _is_production_runtime():
        if not database_url or database_url.startswith("sqlite"):
            raise RuntimeError(
                "DATABASE_URL (Neon PostgreSQL) is required in Render/production. "
                "Local SQLite fallback is disabled."
            )
        return database_url

    return database_url or "sqlite:///body_in_progress.db"


def _ensure_schema_columns():
    engine = db.engine
    inspector = inspect(engine)
    dialect = engine.dialect.name

    created_at_col = (
        "TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
        if dialect != "sqlite"
        else "TIMESTAMP"
    )

    column_patches = {
        "users": [
            ("name", "VARCHAR(120)"),
            ("role", "VARCHAR(20) NOT NULL DEFAULT 'user'"),
            ("account_status", "VARCHAR(20) NOT NULL DEFAULT 'active'"),
            ("status_reason", "TEXT"),
            ("status_updated_at", "TIMESTAMP"),
            ("profile_photo", "TEXT"),
            ("birth_date", "DATE"),
            ("height", "DOUBLE PRECISION"),
            ("created_at", created_at_col),
        ],
        "posts": [
            ("user_id", "INTEGER"),
            ("is_deleted", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("deleted_at", "TIMESTAMP"),
            ("deleted_by_id", "INTEGER"),
            ("deletion_reason", "TEXT"),
        ],
        "stories": [
            ("user_id", "INTEGER"),
            ("is_deleted", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("deleted_at", "TIMESTAMP"),
            ("deleted_by_id", "INTEGER"),
            ("deletion_reason", "TEXT"),
        ],
    }

    for table_name, columns in column_patches.items():
        if not inspector.has_table(table_name):
            continue
        existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
        for col_name, col_type in columns:
            if col_name not in existing_cols:
                ddl = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}"
                if dialect == "sqlite" and "NOT NULL" in col_type and "DEFAULT" not in col_type:
                    ddl = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type.replace('NOT NULL', '')}"
                db.session.execute(text(ddl))

    if dialect == "postgresql" and inspector.has_table("users"):
        db.session.execute(
            text("ALTER TABLE users ALTER COLUMN profile_photo TYPE TEXT")
        )

    db.session.commit()


def create_app(test_config=None):
    app = Flask(__name__)

    app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "body-in-progress-elite-secure-key")
    app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY", "body-in-progress-jwt-secret-key")
    app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024

    resolved_db_uri = _resolve_database_uri()
    app.config["SQLALCHEMY_DATABASE_URI"] = resolved_db_uri
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

    if not resolved_db_uri.startswith("sqlite"):
        app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
            "pool_pre_ping": True,
            "pool_recycle": 300,
        }

    if test_config is not None:
        app.config.update(test_config)

    db.init_app(app)
    jwt.init_app(app)

    frontend_url = (os.environ.get("FRONTEND_URL") or "").strip()
    if frontend_url and frontend_url != "*":
        allowed_origins = [
            frontend_url.rstrip("/"),
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    else:
        allowed_origins = "*"

    cors.init_app(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
    )

    from backend.routes import main_bp
    app.register_blueprint(main_bp)

    @app.before_request
    def track_request_context():
        g.request_method = request.method
        g.request_path = request.path
        g.is_production_db = _is_production_runtime()

    @app.after_request
    def attach_runtime_headers(response):
        response.headers["X-BIP-Storage-Target"] = "neon" if _is_production_runtime() else "local"
        return response

    frontend_dist = os.path.realpath(
        os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
    )

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_frontend(path):
        if path.startswith("api/"):
            return {"error": "Not found"}, 404

        if os.path.isdir(frontend_dist):
            target_file = os.path.realpath(os.path.join(frontend_dist, path))
            if (
                path
                and os.path.commonpath([frontend_dist, target_file]) == frontend_dist
                and os.path.isfile(target_file)
            ):
                return send_from_directory(frontend_dist, path)
            index_file = os.path.join(frontend_dist, "index.html")
            if os.path.isfile(index_file):
                return send_from_directory(frontend_dist, "index.html")

        return {"status": "backend running", "frontend_dist_found": os.path.isdir(frontend_dist)}, 200

    with app.app_context():
        import backend.models  
        try:
            db.create_all()
            _ensure_schema_columns()
        except Exception:
            db.session.rollback()
            raise

    return app
