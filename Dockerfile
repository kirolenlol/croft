FROM node:22-bookworm-slim
WORKDIR /opt/croft
RUN npm install --global pnpm@10.29.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
COPY tsconfig.json ./
RUN pnpm build && mkdir /data && chown node:node /data
ENV CROFT_CONTAINER=1 CROFT_HOME=/data NODE_ENV=production
USER node
EXPOSE 4310
CMD ["node","--import","tsx","apps/server/src/index.ts"]
