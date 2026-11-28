# key-proxy: Node's standard library only (see README.md), nothing to install
FROM node:22-alpine

WORKDIR /app
COPY server.js ./

# config.json and keys.json come from the key-proxy-files volume, read-only, at /etc/key-proxy; the hub writes them (its own user, 1001,
# mode 600), so the proxy runs as that user too. The folder is that user's, so the volume starts out as the hub's (whichever
# container mounts it first).
RUN mkdir -p /etc/key-proxy && chown 1001:1001 /etc/key-proxy
USER 1001:1001

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/-/health >/dev/null || exit 1
CMD ["node", "server.js"]
