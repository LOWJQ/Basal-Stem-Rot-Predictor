import logging
import os
import threading
from pathlib import Path

from dotenv import load_dotenv

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix
from routes.accounts import accounts_bp, origin_allowed, require_account
from routes.predict import predict_bp
from routes.health import health_bp
from routes.history import history_bp
from routes.lands import lands_bp
from routes.agent import agent_bp
from services.image_processing import get_model

FRONTEND = Path(__file__).resolve().parents[1] / 'frontend' / 'build'
PROTECTED_BLUEPRINTS = {bp.name for bp in (predict_bp, history_bp, lands_bp, agent_bp)}


def create_app():
    app = Flask(__name__, static_folder=str(FRONTEND / 'static'), static_url_path='/static')
    # Railway supplies the external scheme through its reverse proxy.
    if os.environ.get('BSR_TRUST_PROXY') == '1':
        app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1)

    frames_dir = os.path.join(os.path.dirname(__file__), "output", "frames")
    os.makedirs(frames_dir, exist_ok=True)

    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

    app.register_blueprint(health_bp)
    for blueprint in (accounts_bp, predict_bp, history_bp, lands_bp, agent_bp):
        app.register_blueprint(blueprint, url_prefix='/api')

    @app.before_request
    def protect_api():
        if request.blueprint == accounts_bp.name or request.blueprint in PROTECTED_BLUEPRINTS:
            if request.method in ('POST', 'PATCH', 'PUT', 'DELETE') and not origin_allowed(request.headers.get('Origin')):
                return jsonify(error='Open Basal Stem Rot Predictor from its configured web address.'), 403
            if request.blueprint in PROTECTED_BLUEPRINTS:
                return require_account()

    @app.after_request
    def prevent_private_caching(response):
        if request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.get('/')
    @app.get('/analysis.html')
    def frontend():
        return send_from_directory(FRONTEND, 'index.html')

    @app.get('/<any(app.css,Palm_Oil_Background_IMG.jpg):filename>')
    def frontend_asset(filename):
        return send_from_directory(FRONTEND, filename)

    @app.get('/landing/<path:filename>')
    def landing_asset(filename):
        return send_from_directory(FRONTEND / 'landing', filename)

    @app.errorhandler(413)
    def too_large(e):
        return jsonify({"error": "File too large. Max 10MB allowed."}), 413

    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"error": "Endpoint not found"}), 404

    @app.errorhandler(500)
    def server_error(e):
        return jsonify({"error": "Internal server error"}), 500

    def _warm_model():
        try:
            get_model()
        except Exception:
            pass

    threading.Thread(target=_warm_model, daemon=True).start()

    return app


app = create_app()

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=False,
        threaded=True,
    )
