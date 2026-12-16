"""Identity issuer: signs 15-minute tokens. Only the platform holds the key."""
from __future__ import annotations

from pathlib import Path

from labs.lab_009.common import admin_ok, load_config, refuse_admin, serve, sign


def main() -> None:
    cfg = load_config()
    key = Path(cfg["key_path"]).read_bytes()

    def issue(req):
        if not admin_ok(req, cfg):
            return refuse_admin()
        sub = req.json.get("sub")
        if not sub:
            return 400, {"error": "sub required"}
        return 200, {"token": sign(key, {"sub": sub, "act_for": req.json.get("act_for")})}

    serve(cfg["port"], {("GET", "/health"): lambda r: (200, {"ok": True}),
                        ("POST", "/admin/issue"): issue}, "issuer")


if __name__ == "__main__":
    main()
