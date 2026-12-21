# NEO desktop over noVNC, for x86_64 ZimaOS.
FROM jlesage/baseimage-gui:debian-13-v4.15.4

ARG NEO_VERSION=2.0.2
ARG NEO_SHA256=d12750d590066d6e4518c8cc659b51b67ef331412f52670da88b66fda590c2bb

RUN add-pkg ca-certificates curl locales xdg-user-dirs xdg-utils dbus-x11 \
    libgtk-3-0t64 libglib2.0-0t64 libnss3 libnspr4 libasound2t64 \
    libgbm1 libdrm2 libegl1 libgl1 libx11-xcb1 libxcb-dri3-0 libxss1 libxtst6 \
    libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libxfixes3 \
    libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 libcups2t64 \
    libdbus-1-3 libsecret-1-0 libpulse0 fonts-dejavu-core procps xdotool && \
    localedef -i el_GR -f UTF-8 el_GR.UTF-8

# Extract the original Linux AppImage, avoiding FUSE or privileged containers.
RUN set -eu; \
    cd /tmp; \
    curl -fL --retry 3 --connect-timeout 30 \
      "https://github.com/hughhowey/neo/releases/download/v${NEO_VERSION}/NEO-${NEO_VERSION}.AppImage" \
      -o neo.AppImage; \
    echo "${NEO_SHA256}  neo.AppImage" | sha256sum -c -; \
    chmod +x neo.AppImage; \
    ./neo.AppImage --appimage-extract >/dev/null; \
    mv squashfs-root /opt/neo; \
    test -x /opt/neo/AppRun; \
    rm neo.AppImage

COPY startapp.sh /startapp.sh
RUN chmod 0755 /startapp.sh && \
    set-cont-env APP_NAME "NEO" && \
    set-cont-env APP_VERSION "${NEO_VERSION}"

LABEL org.opencontainers.image.title="NEO for ZimaOS" \
      org.opencontainers.image.description="NEO writing application over noVNC" \
      org.opencontainers.image.source="https://github.com/Camthalion77/neo" \
      org.opencontainers.image.version="${NEO_VERSION}" \
      org.opencontainers.image.licenses="MIT"
