const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');

let wss = null;

function setupWebSocket(server) {
  wss = new WebSocket.Server({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    // 用 URL 里的 token 做身份校验
    const params = new URL(req.url, 'http://localhost').searchParams;
    const token = params.get('token');
    if (!token) {
      console.log('WebSocket 连接拒绝: 缺少 token');
      ws.close(4001, 'Missing authentication token');
      return;
    }
    try {
      ws.user = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      console.log('WebSocket 连接拒绝: 无效 token');
      ws.close(4001, 'Invalid authentication token');
      return;
    }
    console.log('WebSocket 客户端已连接:', ws.user.username);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        // 客户端订阅单个事件后，只给它推这个事件的消息
        if (msg.type === 'subscribe' && msg.eventId) {
          ws.eventId = msg.eventId;
          console.log('订阅事件:', msg.eventId);
        }
      } catch (e) {
        // 非 JSON 消息直接忽略
      }
    });

    ws.on('close', () => {
      console.log('WebSocket 客户端断开');
    });

    ws.send(JSON.stringify({ type: 'connected', message: 'WebSocket 已连接' }));
  });

  return wss;
}

function broadcast(data) {
  if (!wss) return;
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      // 没指定事件，或客户端订阅的正是这条事件时才推
      if (!data.eventId || !client.eventId || client.eventId === data.eventId) {
        client.send(msg);
      }
    }
  });
}

function broadcastToEvent(eventId, data) {
  if (!wss) return;
  const msg = JSON.stringify({ ...data, eventId });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN && client.eventId === eventId) {
      client.send(msg);
    }
  });
}

module.exports = { setupWebSocket, broadcast, broadcastToEvent };
