import os
from flask import Flask, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect, text

db = SQLAlchemy()
jwt = JWTManager()
cors = CORS()


def _ensure_schema_columns():
    engine = db.engine
    inspector = inspect(engine)
    dialect = engine.dialect.name

    created_at_col = (
        'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'
        if dialect != 'sqlite'
        else 'TIMESTAMP'
    )

    column_patches = {
        'users': [
            ('role', "VARCHAR(20) NOT NULL DEFAULT 'user'"),
            ('account_status', "VARCHAR(20) NOT NULL DEFAULT 'active'"),
            ('status_reason', 'TEXT'),
            ('status_updated_at', 'TIMESTAMP'),
            ('birth_date', 'DATE'),
            ('height', 'DOUBLE PRECISION'),
            ('created_at', created_at_col),
        ],
        'posts': [
            ('user_id', 'INTEGER'),
            ('is_deleted', 'BOOLEAN NOT NULL DEFAULT FALSE'),
            ('deleted_at', 'TIMESTAMP'),
            ('deleted_by_id', 'INTEGER'),
            ('deletion_reason', 'TEXT'),
        ],
        'stories': [
            ('user_id', 'INTEGER'),
            ('is_deleted', 'BOOLEAN NOT NULL DEFAULT FALSE'),
            ('deleted_at', 'TIMESTAMP'),
            ('deleted_by_id', 'INTEGER'),
            ('deletion_reason', 'TEXT'),
        ],
    }

    for table_name, columns in column_patches.items():
        if not inspector.has_table(table_name):
            continue
        existing_cols = {col['name'] for col in inspector.get_columns(table_name)}
        for col_name, col_type in columns:
            if col_name not in existing_cols:
                ddl = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}"
                if dialect == 'sqlite' and 'NOT NULL' in col_type and 'DEFAULT' not in col_type:
                    ddl = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type.replace('NOT NULL', '')}"
                db.session.execute(text(ddl))
    db.session.commit()


def create_app(test_config=None):
    app = Flask(__name__)

    app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'body-in-progress-elite-secure-key')
    app.config['JWT_SECRET_KEY'] = os.environ.get('JWT_SECRET_KEY', 'body-in-progress-jwt-secret-key')

    database_url = os.environ.get('DATABASE_URL')

    if database_url and database_url.startswith('postgres://'):
        database_url = database_url.replace('postgres://', 'postgresql://', 1)

    app.config['SQLALCHEMY_DATABASE_URI'] = database_url or 'sqlite:///body_in_progress.db'
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

    if test_config is not None:
        app.config.update(test_config)

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={r'/api/*': {'origins': os.environ.get('FRONTEND_URL', '*')}},
        allow_headers=['Content-Type', 'Authorization', 'X-Requested-With'],
    )

    from backend.routes import main_bp
    app.register_blueprint(main_bp)

    frontend_dist = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', 'frontend', 'dist')
    )

    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve_frontend(path):
        if path.startswith('api/'):
            return {'error': 'Not found'}, 404

        if os.path.isdir(frontend_dist):
            target_file = os.path.join(frontend_dist, path)
            if path and os.path.isfile(target_file):
                return send_from_directory(frontend_dist, path)
            index_file = os.path.join(frontend_dist, 'index.html')
            if os.path.isfile(index_file):
                return send_from_directory(frontend_dist, 'index.html')

        return {'status': 'backend running', 'frontend_dist_found': os.path.isdir(frontend_dist)}, 200

    with app.app_context():
        import backend.models
        db.create_all()
        _ensure_schema_columns()

    return app