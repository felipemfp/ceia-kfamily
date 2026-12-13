import { nameKey } from '../public/names.js';
import { shoppingList } from './ingredients.js';
import { tally } from './results.js';
import { schedule } from './schedule.js';

export const PARTS = ['entrada', 'primeiro', 'segundo', 'sobremesa', 'bebidas'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I, L, O, 0 e 1
const MAX_BODY = 400_000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const bad = (message) => fail(400, message);
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

// --- validação ---
function str(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') bad(`${label}: texto inválido.`);
  value = value.trim();
  if (required && !value) bad(`${label}: preencha este campo.`);
  if (value.length > max) bad(`${label}: use até ${max} caracteres.`);
  return value;
}
function int(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) bad(`${label}: use um número de ${min} a ${max}.`);
  return value;
}
function date(value) {
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = ok && new Date(`${value}T00:00:00Z`);
  if (!ok || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== value) bad('Data da ceia inválida.');
  return value;
}
function deadline(value) {
  if (value === null || value === undefined) return null;
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  if (Number.isNaN(ms)) bad('Data de encerramento inválida.');
  if (ms <= Date.now()) bad('O encerramento precisa ser no futuro.');
  return new Date(ms).toISOString();
}
// Folga de fuso: no Brasil, a noite da ceia já é o dia seguinte em UTC.
function checkDeadline(closesAt, eventDate) {
  if (closesAt && Date.parse(closesAt) > Date.parse(`${eventDate}T00:00:00Z`) + 38 * 3600000) bad('A votação precisa encerrar até o dia da ceia.');
}
const part = (value) => (PARTS.includes(value) ? value : bad('Parte da ceia desconhecida.'));
function idList(value, allowed) {
  if (!Array.isArray(value)) bad('Lista de pratos inválida.');
  const ids = [...new Set(value)];
  if (ids.some((id) => !allowed.has(id))) bad('Prato que não é desta votação.');
  return ids;
}

async function hash(data) {
  const digest = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomCode() {
  let code = '';
  while (code.length < 6) {
    const [b] = crypto.getRandomValues(new Uint8Array(1));
    if (b < 248) code += ALPHABET[b % 31]; // 248 = 8 × 31, sem viés
  }
  return code;
}
async function readBody(request) {
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY) fail(413, 'Conteúdo grande demais.');
  return buffer;
}
async function readJson(request) {
  const text = new TextDecoder().decode(await readBody(request));
  let body;
  try { body = JSON.parse(text); } catch { bad('Pedido inválido.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad('Pedido inválido.');
  return body;
}

// --- consultas ---
const isClosed = (poll) => !!poll.closed || (poll.closes_at !== null && Date.parse(poll.closes_at) <= Date.now());

async function findPoll(db, code) {
  return (await db.prepare('SELECT * FROM polls WHERE code = ?').bind(code.toUpperCase()).first())
    ?? fail(404, 'Não encontramos nenhuma votação com esse código.');
}
async function isAdmin(poll, request) {
  const token = request.headers.get('x-admin');
  return !!token && (await hash(token)) === poll.admin_hash;
}
const dishRows = async (db, pollId) => (await db.prepare(
  `SELECT d.*, p.dish_id IS NOT NULL AS has_photo FROM dishes d
   LEFT JOIN photos p ON p.dish_id = d.id WHERE d.poll_id = ? ORDER BY d.position`,
).bind(pollId).all()).results;

const publicDish = (d) => ({
  id: d.id, part: d.part, name: d.name, description: d.description, hasPhoto: !!d.has_photo,
  servings: d.servings, ingredients: d.ingredients, steps: d.steps, prepDays: d.prep_days, prepNote: d.prep_note,
});

async function view(db, poll, request) {
  const closed = isClosed(poll);
  const seats = JSON.parse(poll.seats);
  const [dishes, { results: voters }, { results: choices }] = await Promise.all([
    dishRows(db, poll.id),
    db.prepare('SELECT id, name, token_hash FROM voters WHERE poll_id = ? ORDER BY voted_at').bind(poll.id).all(),
    db.prepare('SELECT c.* FROM choices c JOIN voters v ON v.id = c.voter_id WHERE v.poll_id = ?').bind(poll.id).all(),
  ]);
  const token = request.headers.get('x-voter');
  const tokenHash = token && await hash(token);
  const me = tokenHash && voters.find((v) => v.token_hash === tokenHash);
  const mine = (kind) => choices.filter((c) => c.voter_id === me.id && c.kind === kind).map((c) => c.dish_id);

  const data = {
    code: poll.code, title: poll.title, eventDate: poll.event_date, closesAt: poll.closes_at,
    status: closed ? 'closed' : 'open', votersExpected: poll.voters_expected, diners: poll.diners, seats,
    isAdmin: await isAdmin(poll, request),
    dishes: dishes.map(publicDish),
    voters: voters.map(({ id, name }) => ({ id, name })),
    me: me ? { name: me.name, votes: mine('vote'), cannotEat: mine('cannot_eat') } : null,
    results: null, menu: [], shopping: [], schedule: [],
  };
  if (!closed) return data;

  const names = new Map(voters.map((v) => [v.id, v.name]));
  data.results = {};
  const winners = [];
  for (const p of PARTS) {
    const counted = dishes.filter((d) => d.part === p).map((d) => {
      const own = choices.filter((c) => c.dish_id === d.id);
      return {
        id: d.id, name: d.name, votes: own.filter((c) => c.kind === 'vote').length,
        cannotEat: own.filter((c) => c.kind === 'cannot_eat').map((c) => names.get(c.voter_id)),
      };
    }).sort((a, b) => b.votes - a.votes);
    const result = tally(counted, seats[p]);
    winners.push(...result.winners);
    data.results[p] = { dishes: counted, ...result };
  }
  const chosen = new Set(poll.menu ? JSON.parse(poll.menu) : winners);
  const menu = data.dishes.filter((d) => chosen.has(d.id))
    .sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part));
  data.menu = menu.map((d) => d.id);
  data.menuDecided = !!poll.menu;
  data.shopping = shoppingList(menu, poll.diners);
  data.schedule = schedule(menu, poll.event_date);
  return data;
}

// --- ações ---
const INSERT_DISH = `INSERT INTO dishes
  (id, poll_id, part, position, name, description, servings, ingredients, steps, prep_days, prep_note)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

async function createPoll(db, request) {
  const b = await readJson(request);
  const title = str(b.title, 'Nome da ceia', 80, { required: true });
  const eventDate = date(b.eventDate);
  const closesAt = deadline(b.closesAt);
  checkDeadline(closesAt, eventDate);
  const votersExpected = int(b.votersExpected, 'Quantas pessoas vão votar', 1, 100);
  const diners = int(b.diners, 'Quantas pessoas vão comer', 1, 200);
  const seats = Object.fromEntries(PARTS.map((p) => [p, int(b.seats?.[p], 'Quantos pratos entram', 0, 10)]));
  if (!Array.isArray(b.dishes) || b.dishes.length > 60) bad('Use até 60 pratos.');

  const sources = new Map();
  if (b.copyFrom) {
    const old = await findPoll(db, str(b.copyFrom, 'Código', 12));
    for (const d of await dishRows(db, old.id)) sources.set(d.id, d);
  }
  const id = crypto.randomUUID();
  const inserts = [];
  const dishes = b.dishes.map((d, i) => {
    const dish = { id: crypto.randomUUID(), part: part(d?.part), name: str(d.name, 'Nome do prato', 80, { required: true }) };
    const old = d.sourceId ? sources.get(d.sourceId) ?? bad('Prato que não é da votação copiada.') : null;
    inserts.push(db.prepare(INSERT_DISH).bind(
      dish.id, id, dish.part, i, dish.name, str(d.description, 'Descrição', 200),
      old?.servings ?? null, old?.ingredients ?? '', old?.steps ?? '', old?.prep_days ?? 0, old?.prep_note ?? '',
    ));
    if (old?.has_photo) {
      inserts.push(db.prepare('INSERT INTO photos (dish_id, jpeg) SELECT ?, jpeg FROM photos WHERE dish_id = ?').bind(dish.id, old.id));
    }
    return dish;
  });
  for (const p of PARTS) {
    if (seats[p] > 0 && !dishes.some((d) => d.part === p)) bad('Toda parte precisa de pelo menos um prato.');
  }

  const seen = new Set();
  for (const d of dishes) {
    const key = `${d.part}/${nameKey(d.name)}`;
    if (seen.has(key)) bad(`"${d.name}" está repetido na mesma parte.`);
    seen.add(key);
  }

  // O aparelho pode mandar o segredo: se a resposta se perder, repetir o pedido devolve a mesma votação.
  if (b.adminToken !== undefined && !/^[\w-]{32,100}$/.test(b.adminToken)) bad('Pedido inválido.');
  const adminToken = b.adminToken ?? crypto.randomUUID() + crypto.randomUUID();
  const adminHash = await hash(adminToken);
  const existing = async () => {
    const old = await db.prepare('SELECT id, code FROM polls WHERE admin_hash = ?').bind(adminHash).first();
    return old && json({ code: old.code, adminToken, dishes: (await dishRows(db, old.id)).map(({ id: dishId, part: p, name }) => ({ id: dishId, part: p, name })) });
  };
  const repeated = await existing();
  if (repeated) return repeated;
  for (let attempt = 0; ; attempt++) {
    const code = randomCode();
    try {
      await db.batch([
        db.prepare(`INSERT INTO polls (id, code, admin_hash, title, event_date, closes_at, voters_expected, diners, seats, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(id, code, adminHash, title, eventDate, closesAt, votersExpected, diners, JSON.stringify(seats), new Date().toISOString()),
        ...inserts,
      ]);
      return json({ code, adminToken, dishes }, 201);
    } catch (e) {
      if (/UNIQUE.*admin_hash/.test(e.message)) return existing();
      if (attempt >= 4 || !/UNIQUE.*polls\.code/.test(e.message)) throw e;
    }
  }
}

async function saveBallot(db, poll, request) {
  const token = request.headers.get('x-voter') ?? '';
  if (token.length < 32 || token.length > 100) bad('Aparelho não identificado. Recarregue a página.');
  const b = await readJson(request);
  const name = str(b.name, 'Seu nome', 40, { required: true }).replace(/\s+/g, ' ');
  const allowed = new Set((await dishRows(db, poll.id)).map((d) => d.id));
  const votes = idList(b.votes, allowed);
  const cannotEat = idList(b.cannotEat, allowed);
  if (votes.some((id) => cannotEat.includes(id))) bad('Você marcou o mesmo prato como voto e como "não posso comer".');
  if (isClosed(poll)) fail(409, 'A votação já foi encerrada.');

  const tokenHash = await hash(token);
  const voterId = 'SELECT id FROM voters WHERE poll_id = ? AND token_hash = ?';
  const choice = (kind) => (dishId) => db.prepare(
    `INSERT INTO choices (voter_id, dish_id, kind) SELECT id, ?, ? FROM voters WHERE poll_id = ? AND token_hash = ?`,
  ).bind(dishId, kind, poll.id, tokenHash);
  try {
    await db.batch([
      db.prepare(`INSERT INTO voters (id, poll_id, token_hash, name, name_key, voted_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (poll_id, token_hash) DO UPDATE SET name = excluded.name, name_key = excluded.name_key`)
        .bind(crypto.randomUUID(), poll.id, tokenHash, name, nameKey(name), new Date().toISOString()),
      db.prepare(`DELETE FROM choices WHERE voter_id = (${voterId})`).bind(poll.id, tokenHash),
      ...votes.map(choice('vote')),
      ...cannotEat.map(choice('cannot_eat')),
    ]);
  } catch (e) {
    if (/UNIQUE.*name_key/.test(e.message)) {
      fail(409, `Alguém já votou como "${name}". Se não foi você, acrescente o sobrenome. Se trocou de aparelho, peça a quem organiza para liberar seu nome.`);
    }
    throw e;
  }
  return json({ ok: true });
}

async function updatePoll(db, poll, request) {
  const b = await readJson(request);
  if (['diners', 'votersExpected', 'eventDate', 'closesAt'].every((k) => b[k] === undefined)) bad('Nada para salvar.');
  const open = !isClosed(poll);
  if (b.closesAt !== undefined && !open) fail(409, 'A votação já foi encerrada.');
  const diners = b.diners === undefined ? poll.diners : int(b.diners, 'Quantas pessoas vão comer', 1, 200);
  const voters = b.votersExpected === undefined ? poll.voters_expected : int(b.votersExpected, 'Quantas pessoas vão votar', 1, 100);
  const eventDate = b.eventDate === undefined ? poll.event_date : date(b.eventDate);
  const closesAt = b.closesAt === undefined ? poll.closes_at : deadline(b.closesAt);
  if (open) checkDeadline(closesAt, eventDate);
  await db.prepare('UPDATE polls SET diners = ?, voters_expected = ?, event_date = ?, closes_at = ? WHERE id = ?')
    .bind(diners, voters, eventDate, closesAt, poll.id).run();
  return json({ ok: true });
}

async function updateDish(db, poll, dishId, request) {
  const b = await readJson(request);
  const fields = {
    name: () => str(b.name, 'Nome do prato', 80, { required: true }),
    description: () => str(b.description, 'Descrição', 200),
    servings: () => (b.servings === null ? null : int(b.servings, 'Porções', 1, 200)),
    ingredients: () => str(b.ingredients, 'Ingredientes', 5000),
    steps: () => str(b.steps, 'Modo de preparo', 10000),
    prepDays: () => int(b.prepDays, 'Dias de antecedência', 0, 7),
    prepNote: () => str(b.prepNote, 'O que adiantar', 200),
  };
  const columns = { prepDays: 'prep_days', prepNote: 'prep_note' };
  const sent = Object.keys(fields).filter((k) => b[k] !== undefined);
  if (!sent.length) bad('Nada para salvar.');
  if (b.name !== undefined) {
    const name = fields.name();
    const rows = await dishRows(db, poll.id);
    const own = rows.find((d) => d.id === dishId);
    if (rows.some((d) => d.id !== dishId && d.part === own.part && nameKey(d.name) === nameKey(name))) fail(409, `"${name}" já está nessa parte.`);
  }
  await db.prepare(`UPDATE dishes SET ${sent.map((k) => `${columns[k] ?? k} = ?`).join(', ')} WHERE id = ? AND poll_id = ?`)
    .bind(...sent.map((k) => fields[k]()), dishId, poll.id).run();
  return json({ ok: true });
}

async function savePhoto(db, dishId, request) {
  const jpeg = await readBody(request);
  const [a, b, c] = new Uint8Array(jpeg);
  if (a !== 0xff || b !== 0xd8 || c !== 0xff) bad('A foto precisa ser JPEG.');
  await db.prepare('INSERT INTO photos (dish_id, jpeg) VALUES (?, ?) ON CONFLICT (dish_id) DO UPDATE SET jpeg = excluded.jpeg')
    .bind(dishId, jpeg).run();
  return json({ ok: true });
}

async function getPhoto(db, dishId, request) {
  const row = await db.prepare('SELECT jpeg FROM photos WHERE dish_id = ?').bind(dishId).first() ?? fail(404, 'Sem foto.');
  const bytes = new Uint8Array(row.jpeg);
  const etag = `"${(await hash(bytes)).slice(0, 32)}"`;
  const headers = { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache', etag };
  const known = request.headers.get('if-none-match')?.replace(/^W\//, '') === etag;
  return known ? new Response(null, { status: 304, headers }) : new Response(bytes, { headers });
}

async function route(request, db) {
  const path = new URL(request.url).pathname.split('/').slice(2);
  const [root, key, action, id, sub] = path;
  const is = (method, ...shape) => request.method === method && path.length === shape.length
    && shape.every((s, i) => s === '*' || s === path[i]);

  if (is('POST', 'polls')) return createPoll(db, request);
  if (is('GET', 'photos', '*')) return getPhoto(db, key, request);
  if (root !== 'polls' || !key) fail(404, 'Endereço desconhecido.');

  const poll = await findPoll(db, key);
  if (is('GET', 'polls', '*')) return json(await view(db, poll, request));
  if (is('PUT', 'polls', '*', 'ballot')) return saveBallot(db, poll, request);

  // Daqui para baixo, só quem tem o link de organizador.
  if (!(await isAdmin(poll, request))) fail(403, 'Só quem organiza a ceia pode fazer isso.');
  if (is('PATCH', 'polls', '*')) return updatePoll(db, poll, request);
  if (is('POST', 'polls', '*', 'close')) {
    await db.prepare('UPDATE polls SET closed = 1 WHERE id = ?').bind(poll.id).run();
    return json({ ok: true });
  }
  if (is('POST', 'polls', '*', 'reopen')) {
    const closesAt = deadline((await readJson(request)).closesAt);
    await db.prepare('UPDATE polls SET closed = 0, menu = NULL, closes_at = ? WHERE id = ?').bind(closesAt, poll.id).run();
    return json({ ok: true });
  }
  if (is('PUT', 'polls', '*', 'menu')) {
    if (!isClosed(poll)) fail(409, 'Encerre a votação antes de fechar o cardápio.');
    const allowed = new Set((await dishRows(db, poll.id)).map((d) => d.id));
    const menu = idList((await readJson(request)).dishes, allowed);
    await db.prepare('UPDATE polls SET menu = ? WHERE id = ?').bind(JSON.stringify(menu), poll.id).run();
    return json({ ok: true });
  }
  if (is('DELETE', 'polls', '*', 'voters', '*')) {
    await db.batch([
      db.prepare('DELETE FROM choices WHERE voter_id IN (SELECT id FROM voters WHERE id = ? AND poll_id = ?)').bind(id, poll.id),
      db.prepare('DELETE FROM voters WHERE id = ? AND poll_id = ?').bind(id, poll.id),
    ]);
    return json({ ok: true });
  }
  if (is('POST', 'polls', '*', 'dishes')) {
    if (isClosed(poll)) fail(409, 'A votação já foi encerrada.');
    const b = await readJson(request);
    const rows = await dishRows(db, poll.id);
    if (rows.length >= 60) bad('Use até 60 pratos.');
    const dishPart = part(b.part);
    const name = str(b.name, 'Nome do prato', 80, { required: true });
    if (rows.some((d) => d.part === dishPart && nameKey(d.name) === nameKey(name))) fail(409, `"${name}" já está nessa parte.`);
    const dishId = crypto.randomUUID();
    await db.prepare(INSERT_DISH).bind(
      dishId, poll.id, dishPart, (rows.at(-1)?.position ?? -1) + 1, name,
      str(b.description, 'Descrição', 200), null, '', '', 0, '',
    ).run();
    return json({ id: dishId }, 201);
  }
  if (root === 'polls' && action === 'dishes' && id) {
    await db.prepare('SELECT id FROM dishes WHERE id = ? AND poll_id = ?').bind(id, poll.id).first() ?? fail(404, 'Prato não encontrado.');
    if (is('PATCH', 'polls', '*', 'dishes', '*')) return updateDish(db, poll, id, request);
    if (sub === 'photo' && is('PUT', 'polls', '*', 'dishes', '*', 'photo')) return savePhoto(db, id, request);
  }
  return fail(404, 'Endereço desconhecido.');
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env.DB);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(JSON.stringify({ event: 'api_error', method: request.method, message: e.message, stack: e.stack }));
      return json({ error: 'Algo deu errado do nosso lado. Tente de novo.' }, 500);
    }
  },
};
