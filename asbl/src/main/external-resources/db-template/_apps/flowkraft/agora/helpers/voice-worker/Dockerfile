# The Agora's voice worker: Node 24 runs the TypeScript directly (type stripping). espeak-ng is the default voice; Piper (a neural voice on
# the CPU) is in the image, its voice models are downloaded on first use into /models/piper (the datapallas-agora-vw-piper volume).
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz | tar -xz -C /opt && mkdir -p /models/piper && chown node:node /models/piper
WORKDIR /app
COPY package.json ./
# the dependencies are pinned exactly in package.json (the asbl tree keeps no lockfiles; the hub's is the one exception)
RUN npm install --omit=dev
COPY start.sh ./
COPY src ./src
# espeak-ng (Debian's) and Piper's own libespeak-ng are GPL-3.0: the image carries the licence's text (Debian's copy of
# the FSF text) and where their sources are
COPY licenses ./licenses
RUN cp /usr/share/common-licenses/GPL-3 ./licenses/GPL-3.0.txt
USER node
ENV NODE_ENV=production
CMD ["sh", "start.sh"]
