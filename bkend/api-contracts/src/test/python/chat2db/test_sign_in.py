"""Chat2DB's doors, against contracts/security/sign-in.txt: which of its real FastAPI app's routes ask for the
X-Chat2DB-Key and which are open, read from the app, and the app refusing a request without the key."""

from pathlib import Path

import api  # Chat2DB's app: conftest.py puts its folder on the path
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

SIGN_IN = Path(__file__).resolve().parents[4] / "contracts" / "security" / "sign-in.txt"


def chat2db_lines() -> dict:
    """sign-in.txt's chat2db lines: each credential's first word (`none` for an open door) with its paths."""
    doors = {}
    for line in SIGN_IN.read_text(encoding="utf-8").splitlines():
        if not line.startswith("chat2db | "):
            continue
        _, _, credential, where = line.split(" | ")
        doors.setdefault(credential.split(":")[0], []).extend(where.split(", "))
    return doors


def routes_by_key() -> dict:
    """The app's own routes, by whether they ask for the key (`require_key` among their dependencies)."""
    doors = {"X-Chat2DB-Key": [], "none": []}
    for route in api.app.routes:
        if isinstance(route, APIRoute) and route.path.startswith("/api/"):
            keyed = any(dependency.call is api.require_key for dependency in route.dependant.dependencies)
            doors["X-Chat2DB-Key" if keyed else "none"].append(route.path)
    return doors


class TestChat2DBsDoorsAgainstSignIn:
    def test_the_routes_that_ask_for_the_key_and_the_open_ones_are_those_sign_in_txt_lists(self):
        # given
        written = chat2db_lines()

        # when
        served = routes_by_key()

        # then
        assert {door: sorted(paths) for door, paths in served.items()} == \
            {door: sorted(paths) for door, paths in written.items()}, (
            "Chat2DB's doors changed (left: the app, right: the chat2db lines of contracts/security/sign-in.txt). "
            "A route that asks for no key is open on the AI Hub's network: if that is meant, list it with its reason.")

    def test_a_request_without_the_key_or_with_another_is_refused_on_every_keyed_door(self):
        # given
        keyed = chat2db_lines()["X-Chat2DB-Key"]

        with TestClient(api.app) as client:
            # when
            answers = {path: [client.post(path, json={}, headers=headers).status_code
                              for headers in ({}, {"X-Chat2DB-Key": "another-key"})] for path in keyed}

        # then
        assert answers == {path: [401, 401] for path in keyed}

    def test_the_open_doors_answer_without_the_key(self):
        # given
        with TestClient(api.app) as client:
            # when
            health = client.get("/api/health")
            sql = client.post("/api/sql", json={"sql": "select 1"})

        # then: health answers; the SQL door gets past the door to its own question (no database is connected),
        # answered in the error shape
        assert health.status_code == 200
        assert sql.status_code == 400
        assert sql.json() == {"error": "Bad Request",
                              "message": "Not connected to a database. Call /api/connect first."}
