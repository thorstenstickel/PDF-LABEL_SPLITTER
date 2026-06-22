FROM node:26-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install --omit=dev

COPY . .

RUN mkdir -p uploads output temp

EXPOSE 3000

CMD ["npm", "start"]