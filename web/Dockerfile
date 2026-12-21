FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --omit=dev --ignore-scripts && node scripts/pocket-www.js && \
    mkdir -p pocket/www/dict/el && \
    cp node_modules/dictionary-el/index.aff node_modules/dictionary-el/index.dic pocket/www/dict/el/ && \
    node -e "const fs=require('fs');const p='pocket/www/dict/languages.json';const d=JSON.parse(fs.readFileSync(p));d.el='Ελληνικά';fs.writeFileSync(p,JSON.stringify(d))"

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl gosu ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/web /app/web
COPY --from=build /app/app /app/app
COPY --from=build /app/fonts /app/fonts
COPY --from=build /app/locales /app/locales
COPY --from=build /app/print /app/print
COPY --from=build /app/pocket/www/dict /app/pocket/www/dict
COPY --from=build /app/pocket/www/hunspell /app/pocket/www/hunspell
COPY --from=build /app/pocket/www/pocket-spell.js /app/pocket/www/pocket-spell.js
COPY --from=build /app/node_modules/jszip/dist/jszip.min.js /app/node_modules/jszip/dist/jszip.min.js
COPY --from=build /app/build/icon.png /app/build/icon.png
COPY --from=build /app/index.html /app/styles.css /app/i18n.js /app/covers.js /app/manuscript.js /app/package.json /app/whats-new.json /app/LICENSE /app/
RUN chmod 755 /app/web/entrypoint.sh
EXPOSE 8096
ENTRYPOINT ["/app/web/entrypoint.sh"]
