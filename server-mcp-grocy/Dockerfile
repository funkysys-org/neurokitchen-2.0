# Stage 1: Build
FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
# Install all dependencies including devDependencies for compilation
RUN npm install

COPY . .
RUN npm run build

# Stage 2: Runtime
FROM node:20-slim

WORKDIR /app

# Copy only the compiled JS from the builder stage
COPY --from=builder /app/build ./build
COPY --from=builder /app/package*.json ./

# Install ONLY production dependencies
RUN npm install --production

CMD ["node", "build/index.js"]
