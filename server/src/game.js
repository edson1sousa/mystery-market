import { randomBytes } from 'node:crypto';
const STARTING_CASH = 100000;
const STARTING_PRICE = 10000;
const MAX_PLAYERS = 4;
const MAX_ROUNDS = 10;
const ROUND_SECONDS = 30;

const COMPANY_TEMPLATES = [
  { id: 'aurora', name: 'Aurora Energia', symbol: 'AUR', color: '#eab308', rule: 'volume', secret: 'O preço sobe quando o volume negociado na rodada é par e cai quando é ímpar.', clue: 'Observe a quantidade total de ações negociadas, não apenas o número de compradores.' },
  { id: 'nexus', name: 'Nexus Tecnologia', symbol: 'NEX', color: '#8b5cf6', rule: 'round', secret: 'O preço sobe nas rodadas múltiplas de 3 e cai nas demais.', clue: 'O calendário da partida importa mais que as negociações desta empresa.' },
  { id: 'vertex', name: 'Vertex Saúde', symbol: 'VTX', color: '#06b6d4', rule: 'majority', secret: 'O preço sobe se mais jogadores comprarem do que venderem; caso contrário, cai.', clue: 'Compare a quantidade de participantes que compraram com os que venderam.' },
  { id: 'orion', name: 'Órion Alimentos', symbol: 'ORI', color: '#22c55e', rule: 'cycle', secret: 'A variação alterna: sobe nas rodadas ímpares e cai nas pares.', clue: 'A paridade da rodada determina a direção do movimento.' },
  { id: 'pulse', name: 'Pulse Mobilidade', symbol: 'PLS', color: '#f97316', rule: 'volume-high', secret: 'O preço sobe se o volume total de ações negociadas for maior que 5; caso contrário, cai.', clue: 'Existe um limite de volume negociado que muda o resultado.' },
  { id: 'atlas', name: 'Atlas Logística', symbol: 'ATL', color: '#ec4899', rule: 'buyers', secret: 'O preço sobe se pelo menos dois jogadores diferentes comprarem a ação na rodada.', clue: 'O número de compradores distintos é o dado decisivo.' },
  { id: 'zenith', name: 'Zenith Comunicação', symbol: 'ZEN', color: '#64748b', rule: 'flat', secret: 'O preço permanece estável nas rodadas pares e varia nas ímpares, alternando alta e baixa.', clue: 'Há rodadas sem variação; nas outras, a direção segue um ciclo.' }
];
const MARKET_EVENTS = [
  { title: 'Contrato inesperado', description: 'Uma empresa recebe um contrato importante: valorização extra de 5%.', effect: 1 },
  { title: 'Custos operacionais', description: 'O aumento dos custos pressiona uma empresa: queda extra de 5%.', effect: -1 },
  { title: 'Mercado estável', description: 'Nenhum evento extraordinário nesta rodada.', effect: 0 }
];
const makeCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
const makeToken = () => randomBytes(24).toString('hex');

export class GameStore {
  constructor() { this.rooms = new Map(); }
  snapshot() { return [...this.rooms.values()].map(room => ({ ...room, hostSocketId: null, players: room.players.map(p => ({ ...p, id: null, connected: false })) })); }
  restore(rows) { for (const data of rows || []) { const room = { ...data, round: Math.min(data.round || 0, MAX_ROUNDS), maxRounds: MAX_ROUNDS, roundSeconds: ROUND_SECONDS, roundEndsAt: data.status === 'playing' ? Date.now() + ROUND_SECONDS * 1000 : data.roundEndsAt, hostSocketId: null, players: (data.players || []).map(p => ({ ...p, id: null, connected: false })) }; this.rooms.set(room.code, room); } }
  createRoom(hostSocketId, hostName = 'Administrador') {
    let code; do { code = makeCode(); } while (this.rooms.has(code));
    const companies = COMPANY_TEMPLATES.map(c => ({ ...c, price: STARTING_PRICE, history: [STARTING_PRICE], lastChange: 0 }));
    const room = { code, status: 'lobby', round: 0, maxRounds: MAX_ROUNDS, roundSeconds: ROUND_SECONDS, roundEndsAt: null, hostSocketId, hostToken: makeToken(), hostName, players: [], companies, orders: [], createdAt: Date.now(), revealedRules: 0, lastEvent: null, marketHistory: [], clueCost: 5000, finalResults: null };
    this.rooms.set(code, room); return room;
  }
  get(code) { return this.rooms.get(String(code || '').toUpperCase()); }
  join(code, socketId, name) {
    const room = this.get(code);
    if (!room) throw new Error('Sala não encontrada.');
    if (room.status !== 'lobby') throw new Error('A partida já começou.');
    if (room.players.length >= MAX_PLAYERS) throw new Error('A sala já está completa.');
    const cleanName = String(name || '').trim().slice(0, 18);
    if (!cleanName) throw new Error('Informe seu nome.');
    if (room.players.some(p => p.name.toLowerCase() === cleanName.toLowerCase())) throw new Error('Esse nome já está em uso.');
    const player = { id: socketId, resumeToken: makeToken(), name: cleanName, cash: STARTING_CASH, portfolio: Object.fromEntries(room.companies.map(c => [c.id, 0])), ordersThisRound: [], cluesUsed: [], clues: [], connected: true, disconnectedAt: null };
    room.players.push(player); return player;
  }
  resumePlayer(code, token, socketId) {
    const room = this.get(code); if (!room) throw new Error('Sala não encontrada.');
    const player = room.players.find(p => p.resumeToken === token); if (!player) throw new Error('Sessão não encontrada. Entre novamente com o código da sala.');
    player.id = socketId; player.connected = true; player.disconnectedAt = null; return { room, player };
  }
  resumeHost(code, token, socketId) {
    const room = this.get(code); if (!room || !token || room.hostToken !== token) throw new Error('Sessão do administrador não encontrada.');
    room.hostSocketId = socketId; return room;
  }
  publicState(room) {
    return { code: room.code, status: room.status, round: room.round, maxRounds: room.maxRounds || MAX_ROUNDS, roundSeconds: room.roundSeconds || ROUND_SECONDS, roundEndsAt: room.roundEndsAt, maxPlayers: MAX_PLAYERS,
      players: room.players.map(p => ({ id: p.id, name: p.name, connected: !!p.connected, cash: p.cash, portfolio: p.portfolio, netWorth: p.cash + room.companies.reduce((s,c) => s + (p.portfolio[c.id] || 0) * c.price, 0) })),
      companies: room.companies.map(({id,name,symbol,color,price,history,lastChange}) => ({id,name,symbol,color,price,history,lastChange})),
      revealedRules: room.revealedRules, lastEvent: room.lastEvent, marketHistory: room.marketHistory.slice(-30),
      feed: room.orders.slice(-12).map(o => ({ text: o.publicText, round: o.round })), finalResults: room.finalResults }; 
  }
  privateState(room, playerId) {
    const player = room.players.find(p => p.id === playerId);
    if (!player) return null;
    return { id: player.id, name: player.name, cash: player.cash, portfolio: player.portfolio, clues: player.clues,
      rules: room.companies.filter((c,i) => i < room.revealedRules).map(c => ({ companyId: c.id, text: c.secret })) };
  }
  start(room) {
    if (room.players.length !== MAX_PLAYERS || room.players.some(p => !p.connected || !p.id)) throw new Error(`São necessários ${MAX_PLAYERS} jogadores conectados para iniciar.`);
    room.status = 'playing'; room.round = 1; room.roundEndsAt = Date.now() + room.roundSeconds * 1000;
    room.marketHistory.push({ round: 1, text: 'A negociação começou. O mercado está aberto.' });
  }
  trade(room, playerId, companyId, side, quantity) {
    if (room.status !== 'playing') throw new Error('A partida não está em andamento.');
    const player = room.players.find(p => p.id === playerId);
    const company = room.companies.find(c => c.id === companyId);
    if (!player || !company) throw new Error('Jogador ou empresa inválidos.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new Error('Quantidade deve ser entre 1 e 20 ações.');
    const total = company.price * quantity;
    if (side === 'buy') { if (player.cash < total) throw new Error('Saldo insuficiente.'); player.cash -= total; player.portfolio[companyId] += quantity; }
    else if (side === 'sell') { if (player.portfolio[companyId] < quantity) throw new Error('Você não possui ações suficientes.'); player.cash += total; player.portfolio[companyId] -= quantity; }
    else throw new Error('Operação inválida.');
    player.ordersThisRound.push({ companyId, side, quantity });
    room.orders.push({ round: room.round, playerId, publicText: `${player.name} ${side === 'buy' ? 'comprou' : 'vendeu'} ${quantity} ação(ões) de ${company.symbol}.` });
  }
  requestClue(room, playerId, companyId) {
    if (room.status !== 'playing') throw new Error('As pistas ficam disponíveis durante a partida.');
    const player = room.players.find(p => p.id === playerId); const company = room.companies.find(c => c.id === companyId);
    if (!player || !company) throw new Error('Jogador ou empresa inválidos.');
    if (player.cluesUsed.includes(companyId)) throw new Error('Você já investigou esta empresa.');
    if (player.cash < room.clueCost) throw new Error('Saldo insuficiente para investigar.');
    player.cash -= room.clueCost; player.cluesUsed.push(companyId);
    const clue = { companyId, symbol: company.symbol, text: company.clue, round: room.round };
    player.clues.push(clue); return clue;
  }
  advance(room) {
    if (room.status !== 'playing') throw new Error('A partida não está em andamento.');
    const completedRound = room.round;
    const nextRound = completedRound + 1;
    for (const c of room.companies) {
      const orders = room.players.flatMap(p => p.ordersThisRound.filter(o => o.companyId === c.id).map(o => ({...o, playerId:p.id})));
      const buys = orders.filter(o => o.side === 'buy'); const sells = orders.filter(o => o.side === 'sell');
      const volume = orders.reduce((s,o) => s + o.quantity, 0); let direction = 0;
      switch (c.rule) {
        case 'volume': direction = volume % 2 === 0 ? 1 : -1; break;
        case 'round': direction = nextRound % 3 === 0 ? 1 : -1; break;
        case 'majority': direction = buys.length > sells.length ? 1 : -1; break;
        case 'cycle': direction = nextRound % 2 === 1 ? 1 : -1; break;
        case 'volume-high': direction = volume > 5 ? 1 : -1; break;
        case 'buyers': direction = new Set(buys.map(o => o.playerId)).size >= 2 ? 1 : -1; break;
        case 'flat': direction = nextRound % 2 === 0 ? 0 : (nextRound % 4 === 1 ? 1 : -1); break;
      }
      const delta = Math.round(c.price * 0.05) * direction;
      c.price = Math.max(1000, c.price + delta); c.lastChange = delta; c.history.push(c.price);
    }
    const event = MARKET_EVENTS[Math.floor(Math.random() * MARKET_EVENTS.length)];
    let eventText = event.description;
    if (event.effect !== 0) {
      const target = room.companies[Math.floor(Math.random() * room.companies.length)];
      const extra = Math.round(target.price * 0.05) * event.effect;
      target.price = Math.max(1000, target.price + extra); target.lastChange += extra; target.history[target.history.length - 1] = target.price;
      eventText += ` ${target.name} foi afetada.`;
    }
    room.lastEvent = { title: event.title, description: eventText, round: completedRound };
    room.marketHistory.push({ round: completedRound, text: `Rodada ${completedRound} encerrada. ${eventText}` });
    room.players.forEach(p => { p.ordersThisRound = []; });
    room.round = nextRound; room.revealedRules = Math.min(7, Math.floor(nextRound * 7 / MAX_ROUNDS));
    if (room.round > MAX_ROUNDS) { room.status = 'finished'; room.round = MAX_ROUNDS; room.roundEndsAt = null; room.finalResults = this.results(room); room.marketHistory.push({ round: MAX_ROUNDS, text: `Partida encerrada após ${MAX_ROUNDS} rodadas. Patrimônio final calculado.` }); }
    else room.roundEndsAt = Date.now() + room.roundSeconds * 1000;
  }
  results(room) {
    return room.players.map(p => {
      const holdings = room.companies.reduce((sum, c) => sum + (p.portfolio[c.id] || 0) * c.price, 0);
      return { name: p.name, cash: p.cash, holdings, netWorth: p.cash + holdings, portfolio: { ...p.portfolio } };
    }).sort((a, b) => b.netWorth - a.netWorth).map((p, i) => ({ ...p, position: i + 1 }));
  }
}
