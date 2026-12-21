#!/bin/sh
set -eu
umask 077
mkdir -p /data/library /data/tls
if [ ! -s /data/tls/key.pem ] || [ ! -s /data/tls/cert.pem ]; then
  openssl req -x509 -nodes -newkey rsa:3072 -days 825 -subj '/CN=zima.lan' -addext 'subjectAltName=DNS:zima.lan,DNS:localhost' -keyout /data/tls/key.pem -out /data/tls/cert.pem
fi
chown node:node /data /data/library /data/tls /data/tls/key.pem /data/tls/cert.pem
exec gosu node node /app/web/server.cjs
