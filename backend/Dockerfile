FROM node:20-slim

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

# API key / config come from environment variables at runtime, never baked
# into the image. Provide them via `docker run -e` or your host's env config.
ENV PORT=5000
EXPOSE 5000

CMD ["node", "src/server.js"]
