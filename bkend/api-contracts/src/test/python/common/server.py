"""The started DataPallas server, as the Python tests reach it: its address, written by the Maven test run (or
`npm run server`) to target/contract-server.json once it answers."""

import json
from pathlib import Path

# src/test/python/common/server.py -> the module folder
ADDRESS_FILE = Path(__file__).resolve().parents[4] / "target" / "contract-server.json"


def started_server() -> dict:
    if not ADDRESS_FILE.is_file():
        raise RuntimeError(
            f"No started DataPallas server: {ADDRESS_FILE} is missing. "
            "Run the tests through Maven (npm test), or start the server with npm run server first."
        )
    return json.loads(ADDRESS_FILE.read_text(encoding="utf-8"))
