FROM node:26-slim
WORKDIR /app
# Claude Code (bundled with the Agent SDK) needs CA certificates.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=8787 COACH_DATA_DIR=/state/data CLAUDE_CONFIG_DIR=/state/claude HOME=/state/home
EXPOSE 8787
CMD ["node_modules/.bin/tsx", "server/index.ts"]
