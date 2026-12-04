"""Chat2DB as its tests run it: its real FastAPI app (helpers/chat2db/py) in this process, with its files in a
temporary folder: the key its own start makes, and a dummy token of its own for its calls (a test that reaches the
started server gives it a real one).

Set before any test imports Chat2DB's modules: they read these when imported."""

import os
import sys
import tempfile
from pathlib import Path

MODULE = Path(__file__).resolve().parents[4]
CHAT2DB = MODULE.parents[1] / "asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/helpers/chat2db/py"

FILES = Path(tempfile.mkdtemp(prefix="chat2db-contracts-"))
(FILES / "chat2db-token.txt").write_text("dummy-chat2db-token", encoding="utf-8")
os.environ["CHAT2DB_KEY_FILE"] = str(FILES / "chat2db-key" / "key")
os.environ["DATAPALLAS_TOKEN_FILE"] = str(FILES / "chat2db-token.txt")
sys.path.insert(0, str(CHAT2DB))
