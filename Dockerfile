FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS base
WORKDIR /srv/pulse
COPY package*.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY packages/shared/package.json packages/shared/

FROM base AS build
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY packages/shared/src packages/shared/src
COPY tsconfig.json ./

FROM build AS ui
COPY apps/frontend apps/frontend
RUN npm run build -w frontend

FROM base AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates iputils-ping && rm -rf /var/lib/apt/lists/*
COPY packages/shared/src packages/shared/src
COPY apps/backend/prisma.config.ts apps/backend/
COPY apps/backend/prisma apps/backend/prisma
COPY apps/backend/src apps/backend/src

FROM runtime AS migrate
COPY --from=build /srv/pulse/node_modules ./node_modules
RUN npm run db:generate -w backend
USER node
CMD ["npm","run","db:deploy","-w","backend"]

FROM runtime AS backend
RUN npm ci --workspace=backend --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY --from=migrate /srv/pulse/apps/backend/src/generated apps/backend/src/generated
ENV NODE_ENV=production
USER node
CMD ["node","--import","tsx","apps/backend/src/server.ts"]

FROM nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce AS web
COPY --from=ui /srv/pulse/apps/frontend/dist/ /usr/share/nginx/html/
COPY deploy/default.conf.template /etc/nginx/templates/default.conf.template
