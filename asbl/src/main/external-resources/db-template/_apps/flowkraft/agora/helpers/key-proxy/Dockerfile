# key-proxy: Node's standard library only (see README.md); the openssl command makes the installation's CA and its certificates
FROM node:22-alpine

# 443 in its network namespace, which letta-code shares (Letta Code's own providers at their own addresses): the node binary alone
# may take a port under 1024, the proxy still runs as its own user. The agents' users in letta-code may not (no such right there).
RUN apk add --no-cache openssl libcap-utils \
 && setcap cap_net_bind_service=+ep "$(readlink -f /usr/local/bin/node)" \
 && apk del libcap-utils

WORKDIR /app
COPY server.js ./

# config.json and keys.json come from the datapallas-agora-kp-files volume, read-only, at /etc/key-proxy; the hub writes them (its own user, 1001,
# mode 600), so the proxy runs as that user too. The folder is that user's, so the volume starts out as the hub's (whichever
# container mounts it first). /var/lib/key-proxy (the datapallas-agora-kp-tls volume): the installation's CA, made at the first start, the
# proxy's own (its key never leaves this container).
RUN mkdir -p /etc/key-proxy /var/lib/key-proxy && chown 1001:1001 /etc/key-proxy /var/lib/key-proxy && chmod 700 /var/lib/key-proxy
USER 1001:1001

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/-/health >/dev/null || exit 1
CMD ["node", "server.js"]
