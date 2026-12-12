The Agora (_apps/flowkraft/agora): what its Docker images hold, each under its own licence

The Agora runs in the images DataPallas builds (flowkraft/datapallas-agora:<version>-<part>, from the Dockerfiles in
_apps/flowkraft) and in LiveKit's own server image. The operating system packages of each image are under their own
licences, which the image holds (Debian and Ubuntu: /usr/share/doc/<package>/copyright).

  The hub (agora/ui-startpage, image -fe)
    Node.js 22 (MIT) on Alpine Linux; Next.js and React (MIT), Letta Code and Letta's SDKs (Apache-2.0), LiveKit's
    client and server SDKs (Apache-2.0) and the other npm packages in npm-packages-hub.txt.

  Letta Code (agora/helpers/letta-code, image -lc)
    Letta Code (@letta-ai/letta-code, Apache-2.0) on Letta's own image ghcr.io/letta-ai/letta-code (Debian 12,
    Node.js 22 (MIT), Python 3.11 (PSF License)). Letta Code's npm packages include @cursor/sdk (Cursor SDK License:
    Anysphere Inc., all rights reserved, used under Cursor's Terms of Service).
    agent-browser (Apache-2.0) with the Google Chrome build it downloads (Google's terms for Chrome,
    https://www.google.com/chrome/terms/).

  Code Server (__devcontainer/Dockerfile.code-server, image -cs)
    code-server (MIT, Coder Technologies), with VS Code's open source build (MIT).
    Ubuntu 24.04 LTS, Node.js 24 (MIT) and the browser Playwright (Apache-2.0) installs for agent-browser: Google
    Chrome for Testing (Google's terms for Chrome, https://www.google.com/chrome/terms/; built from Chromium, whose
    licences are in its own credits), with Google's Widevine CDM under Google's own licence.
    Kilo Code (MIT), claude-code-router (@musistudio/claude-code-router, MIT), agent-browser (Apache-2.0), and the
    VS Code extensions ESLint, REST Client, VSCode Great Icons, PlantUML and Org Mode (MIT each).
    Claude Code is not in the image: Code Server installs it from Anthropic at its first start, under Anthropic's
    terms (https://code.claude.com/docs/en/legal-and-compliance).

  The voice worker (agora/helpers/voice-worker, image -vw)
    Node.js 24 (MIT) on Debian 12.
    LiveKit Agents (@livekit/agents, Apache-2.0) and LiveKit's rtc-node (@livekit/rtc-node, Apache-2.0); the Silero
    plugin (@livekit/agents-plugin-silero, Apache-2.0) with the Silero VAD model (MIT); LiveKit's local inference
    (@livekit/local-inference: its code Apache-2.0, its models under the LiveKit Model License, which allows them
    with LiveKit Agents only, as the voice worker uses them); ONNX Runtime (onnxruntime-node, MIT); the other npm
    packages in npm-packages-voice-worker.txt.
    Piper 2023.11.14-2 (MIT, Michael Hansen), with ONNX Runtime 1.14.1 (MIT) and its own build of libespeak-ng
    (GPL-3.0-or-later). The Piper voices and their credits: piper-voices.txt.
    espeak-ng 1.51, Debian's package (GPL-3.0-or-later).
    GPL-3.0.txt is the licence's text; espeak-ng-source.txt says where the sources of both espeak-ng builds are.
    The image carries both files too, in /app/licenses.

  Chat2DB (agora/helpers/chat2db, image -ch2db)
    Python 3.11 (PSF License) on Debian 13; the Python packages in python-packages-chat2db.txt.

  The key proxy (agora/helpers/key-proxy, image -kp)
    Node.js 22 (MIT) and OpenSSL (Apache-2.0) on Alpine Linux; Node's standard library only.

  LiveKit's server (livekit/livekit-server, LiveKit's own image)
    Apache-2.0.
