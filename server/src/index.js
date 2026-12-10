import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { GameStore } from './game.js';
import { GameDatabase } from './database.js';

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',').map(origin => origin.trim()).filter(Boolean);
const corsOrigin = allowedOrigins.length ? allowedOrigins : true;
app.use(cors({ origin: corsOrigin }));
app.use(express.json());
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: corsOrigin, methods: ['GET', 'POST'] } });
const store = new GameStore();
const database = new GameDatabase();
let saveQueue = Promise.resolve();
const persist = () => {
  saveQueue = saveQueue.then(() => database.saveAll(store.snapshot())).catch(error => console.error('Falha ao salvar no MySQL:', error.message));
  return saveQueue;
};
app.get('/health', (_, res) => res.json({ ok: true, service: 'mystery-market', persistence: database.pool ? 'mysql' : 'memory' }));
const emitRoom = room => {
  io.to(room.code).emit('room:state', store.publicState(room));
  room.players.forEach(p => { if (p.id) io.to(p.id).emit('player:private', store.privateState(room, p.id)); });
  if (room.hostSocketId) io.to(room.hostSocketId).emit('host:private', { rules: room.companies.map(c => ({ companyId:c.id, text:c.secret })) });
  persist();
};
const fail = (socket, event, error) => socket.emit(event, { ok: false, message: error.message || 'Ocorreu um erro.' });

io.on('connection', socket => {
  socket.on('host:create', ({ name } = {}, cb = () => {}) => {
    try { const room = store.createRoom(socket.id, String(name || 'Administrador')); socket.join(room.code); cb({ ok:true, code:room.code, hostToken:room.hostToken, state:store.publicState(room) }); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('host:resume', ({ code, token } = {}, cb = () => {}) => {
    try { const room = store.resumeHost(code, token, socket.id); socket.join(room.code); cb({ok:true, code:room.code, state:store.publicState(room)}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('player:join', ({ code, name } = {}, cb = () => {}) => {
    try { const room = store.get(code); if (!room) throw new Error('Sala não encontrada.'); const player = store.join(code, socket.id, String(name || '').trim()); socket.join(room.code); cb({ok:true, playerId:player.id, resumeToken:player.resumeToken, state:store.publicState(room)}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('player:resume', ({ code, token } = {}, cb = () => {}) => {
    try { const { room, player } = store.resumePlayer(code, token, socket.id); socket.join(room.code); cb({ok:true, playerId:player.id, state:store.publicState(room), privateData:store.privateState(room, player.id)}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('host:start', ({ code } = {}, cb = () => {}) => {
    try { const room = store.get(code); if (!room || room.hostSocketId !== socket.id) throw new Error('Apenas o administrador pode iniciar.'); store.start(room); cb({ok:true}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('trade', ({ code, companyId, side, quantity } = {}, cb = () => {}) => {
    try { const room = store.get(code); if (!room || !room.players.some(p => p.id === socket.id)) throw new Error('Você não pertence a esta sala.'); store.trade(room, socket.id, companyId, side, Number(quantity)); cb({ok:true}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('player:clue', ({ code, companyId } = {}, cb = () => {}) => {
    try { const room = store.get(code); if (!room || !room.players.some(p => p.id === socket.id)) throw new Error('Você não pertence a esta sala.'); const clue = store.requestClue(room, socket.id, companyId); cb({ok:true, clue}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('host:advance', ({ code } = {}, cb = () => {}) => {
    try { const room = store.get(code); if (!room || room.hostSocketId !== socket.id) throw new Error('Apenas o administrador pode avançar a rodada.'); store.advance(room); cb({ok:true}); emitRoom(room); }
    catch (e) { cb({ok:false,message:e.message}); }
  });
  socket.on('disconnect', () => {
    for (const room of store.rooms.values()) {
      const player = room.players.find(p => p.id === socket.id);
      if (player) { player.connected = false; player.disconnectedAt = Date.now(); player.id = null; emitRoom(room); }
      if (room.hostSocketId === socket.id) room.hostSocketId = null;
    }
  });
});

setInterval(() => {
  for (const room of store.rooms.values()) {
    if (room.status === 'playing' && room.roundEndsAt && Date.now() >= room.roundEndsAt) {
      try { store.advance(room); emitRoom(room); } catch (error) { console.error('Falha ao avançar rodada:', error); }
    }
  }
}, 500);

const port = Number(process.env.PORT || 3001);
await database.init().then(rows => store.restore(rows)).catch(error => console.error('MySQL indisponível; iniciando sem restauração:', error.message));
httpServer.listen(port, () => console.log(`Mystery Market server on http://localhost:${port}`));
