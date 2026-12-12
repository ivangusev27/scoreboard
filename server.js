const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const PORT = process.env.PORT || 3000;

// Постоянное хранилище: на Amvera это /data, локально — папка проекта
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'data.json');

const server = http.createServer(app);
const io = new Server(server);

// ─── Загрузка данных ──────────────────────────────────────────────
let participants;
let nextId;

function loadData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    participants = parsed.participants;
    nextId = parsed.nextId;
    console.log(`Данные загружены из ${DATA_FILE} (${participants.length} участников)`);
  } catch (err) {
    // Файла нет, он пустой или битый — стартуем со стандартного списка
    console.log(`data.json не найден (${DATA_FILE}) — создаю с участниками по умолчанию`);
    participants = [
      { id: 1, name: 'Ведьма Агата', score: 0 },
      { id: 2, name: 'Маг Олег', score: 0 },
      { id: 3, name: 'Ясновидящая Мира', score: 0 },
      { id: 4, name: 'Экстрасенс Дэн', score: 0 },
    ];
    nextId = Math.max(0, ...participants.map(p => p.id)) + 1;
    saveData();
  }
}

// ─── Сохранение данных ────────────────────────────────────────────
function saveData() {
  try {
    // На всякий случай создаём папку, если её нет (актуально для /data)
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const payload = { participants, nextId };
    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.error('ОШИБКА сохранения в data.json:', err.message);
  }
}

// Загружаем при старте
loadData();

// ─── Express ──────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static('public'));

app.get('/api/participants', (req, res) => {
  res.json(participants);
});

app.post('/api/score', (req, res) => {
  const { id, delta } = req.body;
  const participant = participants.find(p => p.id === id);
  if (!participant) {
    return res.status(404).json({ error: 'Участник не найден' });
  }
  participant.score += delta;
  saveData();
  io.emit('participants-updated', participants);
  res.json(participant);
});

app.post('/api/transfer', (req, res) => {
  const { fromId, toId } = req.body;
  if (fromId === toId) {
    return res.status(400).json({ error: 'Нельзя перевести баллы самому себе' });
  }
  const from = participants.find(p => p.id === fromId);
  const to = participants.find(p => p.id === toId);
  if (!from || !to) {
    return res.status(404).json({ error: 'Участник не найден' });
  }
  to.score += from.score;
  from.score = 0;
  saveData();
  io.emit('participants-updated', participants);
  res.json({ from, to });
});

app.post('/api/participants', (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Имя не может быть пустым' });
  }
  const participant = { id: nextId++, name: name.trim(), score: 0 };
  participants.push(participant);
  saveData();
  io.emit('participants-updated', participants);
  res.json(participant);
});

app.patch('/api/participants/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const { name } = req.body;
  const participant = participants.find(p => p.id === id);
  if (!participant) {
    return res.status(404).json({ error: 'Участник не найден' });
  }
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Имя не может быть пустым' });
  }
  participant.name = name.trim();
  saveData();
  io.emit('participants-updated', participants);
  res.json(participant);
});

app.delete('/api/participants/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const index = participants.findIndex(p => p.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Участник не найден' });
  }
  participants.splice(index, 1);
  saveData();
  io.emit('participants-updated', participants);
  res.json({ success: true });
});

// ─── Socket.io ────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('Клиент подключился:', socket.id);
  socket.emit('participants-updated', participants);
});

// ─── Старт сервера ────────────────────────────────────────────────
// Слушаем 0.0.0.0 — обязательно для Amvera и других облаков
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
  console.log(`Данные хранятся в: ${DATA_FILE}`);
});