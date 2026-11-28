"""Fast checks that Chat2DB's calls to Athena carry the installation's API key (letta_chat2db.py): the hub's AI answers only a
signed-in user or the installation itself, so a call without the key is refused with 401. No hub, no model: httpx's MockTransport
answers. Needs httpx, which the Chat2DB image has; run it alone with that image, from the repository root:
  docker run --rm -v "$PWD":/repo:ro <the Chat2DB image> python /repo/frend/reporting/e2e/chat2db/athena-call-sends-installation-key.unit.py
"""
import json
import os
import sys
import tempfile
import unittest

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                "../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/helpers/chat2db/py"))
from letta_chat2db import LettaChat2DB  # noqa: E402


class AthenaCallSendsInstallationKey(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.key_file = os.path.join(self.folder.name, "api-key.txt")
        os.environ["DATAPALLAS_API_KEY_FILE"] = self.key_file
        self.seen = []

        def hub(request):
            self.seen.append(request)
            if request.url.path.endswith("/models"):
                return httpx.Response(200, json={"data": []})
            if json.loads(request.content).get("stream"):
                return httpx.Response(200, text='data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n')
            return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

        self.athena = LettaChat2DB(base_url="http://hub.test/api/openai/athena/v1")
        self.athena._client = httpx.Client(transport=httpx.MockTransport(hub))

    def tearDown(self):
        self.athena.close()
        os.environ.pop("DATAPALLAS_API_KEY_FILE", None)
        self.folder.cleanup()

    def test_every_call_sends_the_key_as_a_bearer(self):
        with open(self.key_file, "w", encoding="utf-8") as f:
            f.write("test-key-123\n")
        self.assertEqual(self.athena.send_message("hi").content, "ok")
        self.assertEqual("".join(self.athena.stream_message("hi")), "ok")
        self.assertTrue(self.athena.health_check())
        self.assertEqual([r.headers.get("authorization") for r in self.seen], ["Bearer test-key-123"] * 3)

    def test_no_key_file_sends_no_header(self):
        self.assertEqual(self.athena.send_message("hi").content, "ok")
        self.assertNotIn("authorization", self.seen[0].headers)

    def test_a_refused_call_says_why(self):
        self.athena._client = httpx.Client(transport=httpx.MockTransport(
            lambda request: httpx.Response(401, json={"error": "Not authenticated"})))
        with self.assertRaisesRegex(ConnectionError, "^Not authenticated$"):
            self.athena.send_message("hi")


if __name__ == "__main__":
    unittest.main(verbosity=2)
