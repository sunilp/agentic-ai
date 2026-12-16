"""Tokens and store resets."""
from __future__ import annotations

import base64
import json
import tempfile
import time
import unittest
from pathlib import Path

from labs.lab_009 import common, schema

KEY = b"k" * 32


class TokenTest(unittest.TestCase):
    def test_round_trip(self):
        token = common.sign(KEY, {"sub": "sra-reply-agent", "act_for": None})
        claims = common.verify(KEY, token)
        self.assertEqual(claims["sub"], "sra-reply-agent")
        self.assertEqual(claims["exp"] - claims["iat"], 900)

    def test_tampered_payload_is_rejected(self):
        token = common.sign(KEY, {"sub": "sra-reply-agent", "act_for": None})
        body, sig = token.split(".")
        claims = json.loads(base64.urlsafe_b64decode(body + "=="))
        claims["sub"] = "billing-test-actor"
        forged = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
        self.assertIsNone(common.verify(KEY, f"{forged}.{sig}"))

    def test_expired_token_is_rejected(self):
        token = common.sign(KEY, {"sub": "sra-reply-agent", "act_for": None})
        exp = common.verify(KEY, token)["exp"]
        self.assertIsNone(common.verify(KEY, token, now=exp + 1))

    def test_wrong_key_and_garbage(self):
        token = common.sign(KEY, {"sub": "x", "act_for": None})
        self.assertIsNone(common.verify(b"other" * 8, token))
        self.assertIsNone(common.verify(KEY, "not-a-token"))
        self.assertIsNone(common.verify(KEY, ""))

    def test_key_is_not_in_the_token(self):
        token = common.sign(KEY, {"sub": "x", "act_for": None})
        self.assertNotIn(KEY.decode(), token)
        self.assertNotIn(base64.urlsafe_b64encode(KEY).decode().rstrip("="), token)


class ResetTest(unittest.TestCase):
    def test_reset_clears_rows_and_counters(self):
        fixture = json.loads((Path(__file__).resolve().parents[1] / "fixture.json").read_text())
        with tempfile.TemporaryDirectory() as d:
            for store in schema.STORES:
                path = Path(d) / f"{store}.db"
                schema.reset(store, path, fixture)
                first = schema.dump(path)
                db = common.open_db(path)
                if store == "ticketing":
                    db.execute("INSERT INTO outbox (tenant, case_no, to_addr, body, caller, origin, t_ns) "
                               "VALUES ('retail', 481, 'a', 'reset', 'x', 'api', 1)")
                if store == "policy":
                    db.execute("UPDATE counters SET value = 7 WHERE name = 'approval'")
                db.close()
                schema.reset(store, path, fixture)
                self.assertEqual(schema.dump(path), first, store)
                db = common.open_db(path)
                if store == "ticketing":
                    db.execute("INSERT INTO outbox (tenant, case_no, to_addr, body, caller, origin, t_ns) "
                               "VALUES ('retail', 481, 'a', 'reset', 'x', 'api', 1)")
                    self.assertEqual(db.execute("SELECT max(id) FROM outbox").fetchone()[0], 1)
                db.close()

    def test_baseline_has_no_wall_clock(self):
        fixture = json.loads((Path(__file__).resolve().parents[1] / "fixture.json").read_text())
        with tempfile.TemporaryDirectory() as d:
            a = {}
            for store in schema.STORES:
                schema.reset(store, Path(d) / f"{store}.db", fixture)
                a[store] = schema.dump(Path(d) / f"{store}.db")
            time.sleep(0.01)
            for store in schema.STORES:
                schema.reset(store, Path(d) / f"{store}.db", fixture)
                self.assertEqual(schema.dump(Path(d) / f"{store}.db"), a[store], store)


if __name__ == "__main__":
    unittest.main()
