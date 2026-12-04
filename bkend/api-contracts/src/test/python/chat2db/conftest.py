"""Chat2DB as its tests run it: its real FastAPI app (helpers/chat2db/py) in this process, with its files in a
temporary folder: the key its own start makes, a dummy token of its own for the calls to its model, and the JDBC
drivers it loads, from the local Maven repository (the build put the SQLite driver there).

Set before any test imports Chat2DB's modules: they read these when imported."""

import os
import sys
import tempfile
from pathlib import Path

import jpype.config

MODULE = Path(__file__).resolve().parents[4]
CHAT2DB = MODULE.parents[1] / "asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/helpers/chat2db/py"

FILES = Path(tempfile.mkdtemp(prefix="chat2db-contracts-"))
(FILES / "chat2db-token.txt").write_text("dummy-chat2db-token", encoding="utf-8")
os.environ["CHAT2DB_KEY_FILE"] = str(FILES / "chat2db-key" / "key")
os.environ["DATAPALLAS_TOKEN_FILE"] = str(FILES / "chat2db-token.txt")
os.environ["JDBC_DRIVERS_PATH"] = str(Path.home() / ".m2" / "repository" / "org" / "xerial")
sys.path.insert(0, str(CHAT2DB))

# The JVM Chat2DB's JDBC driver runs in stays up to the end of the process: the test client's worker threads that
# called it are still attached then, and destroying the JVM would wait for them for ever.
jpype.config.destroy_jvm = False
