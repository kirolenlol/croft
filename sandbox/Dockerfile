FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp
COPY check.mjs /check.mjs
USER 10001
ENTRYPOINT ["node","/check.mjs"]
