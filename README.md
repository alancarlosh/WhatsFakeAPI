# WhatsFakeAPI Backend

Backend independiente de mensajería tipo WhatsApp/Telegram (sin llamadas), pensado para conectar con frontend React Native/Expo.

## Stack

- Node.js + JavaScript
- Express (REST)
- WebSocket nativo con `ws` (tiempo real)
- JWT para auth básica
- Zod para validación de payloads
- Persistencia conmutable: `memory` o `mongo` (recomendado local: `mongo`)

## Estructura

```
src/
  app.js
  server.js
  config/
    env.js
    mongo.js
    in-memory-db.js
  modules/
    auth/
    chats/
    messages/
    socket/
  shared/
    errors/
    middleware/
    types/
    utils/
```

## Cómo correr

1. Instala dependencias:

```bash
npm install
```

2. Crea tu `.env` a partir de `.env.example`:

```bash
cp .env.example .env
```

3. Ejecuta en desarrollo (memoria):

```bash
npm run dev
```

Para desarrollo con Mongo local:

```bash
npm run dev:mongo
```

4. Producción:

```bash
npm start
```

## Variables de entorno

```env
PORT=3000
JWT_SECRET=change_this_secret_for_dev
JWT_EXPIRES_IN=12h
CORS_ORIGIN=*
PERSISTENCE_DRIVER=mongo
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB_NAME=whatsfakeapi
```

### Mongo local (Compass)

Para usar MongoDB local:

```env
PERSISTENCE_DRIVER=mongo
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB_NAME=whatsfakeapi
```

Después ejecuta:

```bash
npm run dev
```

Para migrar a Atlas después, solo cambia `MONGODB_URI` al string de Atlas y conserva `PERSISTENCE_DRIVER=mongo`.

## REST API (contrato mínimo)

### `POST /api/v1/auth/login`
Body:

```json
{
  "username": "alex",
  "password": "123456"
}
```

Modo local sin DB:
- Si el `username` existe en memoria, entra directamente.
- Si no existe, se crea automáticamente en memoria y entra (auto-registro local).

Usuarios seed disponibles (en Mongo local y memoria):
- `alex / 123456`
- `maria / 123456`
- `leo / 123456`

Datos seed iniciales (Mongo local):
- Chats directos: `chat-1` (`alex`<->`maria`) y `chat-2` (`alex`<->`leo`)
- Mensajes seed en ambos chats para validar recarga de bandeja.

Nota (modo curso sin DB): el login no valida existencia real del usuario; acepta cualquier
`username/password` con formato válido y devuelve un JWT mock.

Response:

```json
{
  "token": "jwt_token",
  "user": {
    "id": "u1",
    "username": "alex",
    "name": "Alex Rivera"
  }
}
```

### `GET /api/v1/chats`
Header:

```http
Authorization: Bearer <token>
```

Response:

```json
{
  "chats": [
    {
      "id": "chat-1",
      "contactName": "Maria Gomez",
      "contactHandle": "maria",
      "avatar": "https://...",
      "isOnline": true,
      "unreadCount": 1,
      "pinned": true,
      "lastMessage": {
        "id": "m-1002",
        "author": "me",
        "text": "Si, te paso feedback en 10 min.",
        "sentAt": "2026-04-20T12:01:10.000Z",
        "status": "read"
      }
    }
  ]
}
```

### `GET /api/v1/chats/:chatId/messages`
Header:

```http
Authorization: Bearer <token>
```

Response:

```json
{
  "messages": [
    {
      "id": "m-1001",
      "chatId": "chat-1",
      "author": "other",
      "text": "Hola Alex, ya revisaste el proyecto?",
      "sentAt": "2026-04-20T12:00:00.000Z",
      "status": "read"
    }
  ]
}
```

### `POST /api/v1/chats`
Header:

```http
Authorization: Bearer <token>
```

Body aceptado:

```json
{ "contactId": "u2" }
```

o

```json
{ "userId": "u2" }
```

Response:

```json
{
  "chat": {
    "id": "chat-3"
  }
}
```

### `POST /api/v1/chats/:chatId/read`
Header:

```http
Authorization: Bearer <token>
```

Response:

```json
{
  "chatId": "chat-1",
  "readAt": "2026-04-20T18:00:00.000Z",
  "updatedMessages": 2
}
```

### `GET /api/v1/contacts` (alterno: `GET /api/v1/users`)
Header:

```http
Authorization: Bearer <token>
```

Response:

```json
{
  "contacts": [
    {
      "id": "u2",
      "userId": "u2",
      "name": "Maria Gomez",
      "username": "maria",
      "handle": "maria",
      "avatar": "https://..."
    }
  ]
}
```

## Ejemplos curl

### 1) Login

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"alex","password":"123456"}'
```

### 2) Obtener chats

```bash
curl http://localhost:3000/api/v1/chats \
  -H "Authorization: Bearer TU_TOKEN"
```

### 3) Obtener mensajes de un chat

```bash
curl http://localhost:3000/api/v1/chats/chat-1/messages \
  -H "Authorization: Bearer TU_TOKEN"
```

## Flujo Socket.IO paso a paso

1. Haz login por REST y guarda el `token` JWT.
2. Conecta Socket.IO enviando token en `auth`:

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  transports: ['websocket'],
  auth: { token: 'TU_TOKEN' },
});
```

3. Espera evento del servidor:
- `connected: { transport: "websocket" }`

4. Únete a un chat:

```ts
socket.emit('join_chat', { chatId: 'chat-1' });
```

5. Envía mensaje:

```ts
socket.emit('send_message', {
  chatId: 'chat-1',
  clientId: 'local-temp-id-123',
  text: 'Mensaje desde cliente',
  sentAt: new Date().toISOString(),
});
```

6. Escucha mensajes entrantes:
- `message_received: { chatId, messageId, author, text, sentAt, status }`
- `typing: { chatId, userId, isTyping }`
- `read: { chatId, messageId?, readAt? }`
- `error: { reason }`
- `disconnected: {}`

7. Publica typing:

```ts
socket.emit('typing', {
  chatId: 'chat-1',
  userId: 'u1',
  isTyping: true,
});
```

## Contrato WebSocket implementado

### Cliente -> servidor
- `join_chat: { chatId: string }`
- `send_message: { chatId: string, clientId: string, text: string, sentAt: string }`
- `typing: { chatId: string, userId: string, isTyping: boolean }`
- `read: { chatId: string, messageId?: string, readAt?: string }`

### Servidor -> cliente
- `message_received: { chatId, messageId, author, text, sentAt, status? }`
- `typing: { chatId, userId, isTyping }`
- `read: { chatId, messageId?, readAt? }`
- `connected: { transport: "websocket" }`
- `disconnected: {}`
- `error: { reason }`

## Dónde enchufar una DB real después

Mantén controladores y servicios igual; reemplaza implementaciones in-memory de repositorios:

- `src/modules/auth/auth.repository.js`
- `src/modules/chats/chats.repository.js`
- `src/modules/messages/messages.repository.js`

Pasos sugeridos:
1. Define nuevas clases `MongoAuthRepository` / `PostgresAuthRepository`, etc., implementando las mismas interfaces.
2. Cambia instanciación en rutas/gateway por factories o un contenedor DI.
3. Conserva contratos REST/Socket y servicios para no romper el frontend.

Con esto puedes migrar persistencia sin tocar el contrato público de la API.
