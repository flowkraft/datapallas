"""Chat2DB's routes and request models, written from its real FastAPI app (`app.openapi()`), against
contracts/chat2db/routes.txt, both ways."""

from pathlib import Path

import api  # Chat2DB's app: conftest.py puts its folder on the path

ROUTES = Path(__file__).resolve().parents[4] / "contracts" / "chat2db" / "routes.txt"

# FastAPI's own models for its validation errors, not Chat2DB's
FASTAPI_MODELS = {"HTTPValidationError", "ValidationError"}


def type_of(schema: dict) -> str:
    if "anyOf" in schema:
        return " or ".join(type_of(option) for option in schema["anyOf"])
    if "$ref" in schema:
        return schema["$ref"].rsplit("/", 1)[-1]
    if schema.get("type") == "array":
        return f"array of {type_of(schema.get('items', {}))}"
    return schema.get("type", "any")


def route_lines(openapi: dict) -> list:
    """`METHOD /path | body Model | headers a, b` per route, then `Model.field | type, required|default x`."""
    lines = []
    for path, operations in openapi["paths"].items():
        for method, operation in operations.items():
            body = operation.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {})
            headers = sorted(parameter["name"] for parameter in operation.get("parameters", [])
                             if parameter["in"] == "header")
            parts = [f"{method.upper()} {path}"]
            if body:
                parts.append(f"body {type_of(body)}")
            if headers:
                parts.append(f"headers {', '.join(headers)}")
            lines.append(" | ".join(parts))
    for name, model in openapi.get("components", {}).get("schemas", {}).items():
        if name in FASTAPI_MODELS:
            continue
        required = set(model.get("required", []))
        for field, schema in model.get("properties", {}).items():
            how = "required" if field in required else f"default {schema.get('default')!r}"
            lines.append(f"{name}.{field} | {type_of(schema)}, {how}")
    return sorted(lines)


def written_lines() -> list:
    return [line for line in ROUTES.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]


class TestChat2DBsRoutesAgainstTheirContract:
    def test_the_app_serves_exactly_the_routes_and_fields_routes_txt_writes(self):
        # given
        written = written_lines()

        # when
        served = route_lines(api.app.openapi())

        # then
        assert served == written, (
            "Chat2DB's routes or request fields changed (left: the app, right: contracts/chat2db/routes.txt). The "
            "Agora sends these requests (app/api/chat2db): if the change is meant, update the file and the Agora in "
            "the same commit. "
            "AI agents: stop here and show the owner this message; "
            "change the contract or its test only once the owner says OK (the owner, 2026-12-04)."
        )
