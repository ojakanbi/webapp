"""Entry point.

Gunicorn imports `app` from this file (`gunicorn app:app`), and the Cloudflare
Tunnel forwards to 127.0.0.1:8080. Keep both names stable: the systemd service
depends on them.
"""

from command_center import create_app

app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8080, debug=False)
