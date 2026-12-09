# LiveKit (the Agora's calls)

The media server of the Agora's voice calls: the user's page and the voice worker meet in a room, one per call. The image is
pinned (`livekit/livekit-server:v1.13.7`); this folder holds only `start.sh`, which the compose runs in its place.

At the first start `start.sh` makes the install's own key pair (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) into the `livekit-keys`
volume (`livekit.env`), and keeps it from then on. The Agora reads it (read only) to sign the call tokens; the voice worker reads
it to join the rooms. Nothing is configured by hand and the keys never leave the volume. To make new keys, remove the volume and
start the stack again (the calls on the way end).

The configuration is written at each start: signalling on 7880, media over TCP on 7881 and UDP on 24500-24600 (unless moved, below),
no TURN.

| Setting | What it is |
|---|---|
| `LIVEKIT_NODE_IP` | The address the browsers reach this server at for the media, when it is not the machine's own (behind NAT). Default `127.0.0.1` (the browser on the same machine). |
| `LIVEKIT_PUBLIC_URL` | (the hub's) Where the browsers reach LiveKit, for example `wss://calls.example.com`. Not set: the address the Agora was opened at, on port 7880. |
| `LIVEKIT_RTC_TCP_PORT` | The media port over TCP. Default `7881`. |
| `LIVEKIT_RTC_UDP_START`, `LIVEKIT_RTC_UDP_END` | The media ports over UDP. Default `24500` to `24600`. Move them, with the TCP one, when something else on the machine holds them (another LiveKit, a VoIP server): the compose publishes the same ports and LiveKit tells the browsers which ones to use. Keep them below the systems' ephemeral ports (Linux 32768-60999, Windows 49152-65535): any program may be given one of those, and then LiveKit does not start. |

Ports 7880, 7881 and 24500-24600/udp (or the ones set above) must be open to the browsers.
