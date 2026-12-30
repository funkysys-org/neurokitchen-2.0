FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY . .
RUN npm run build

# MCP servers typically run via stdio, but if exposed as a service 
# they might need a specific runtime.
CMD ["npm", "start"]
