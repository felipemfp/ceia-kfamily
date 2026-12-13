import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const PARTS = ['entrada', 'primeiro', 'segundo', 'sobremesa', 'bebidas'];
const token = (n) => String(n).padStart(32, '0');

async function call(method, path, { body, admin, voter, raw } = {}) {
  const res = await exports.default.fetch(new Request(`https://ceia.test/api${path}`, {
    method,
    headers: { ...(admin && { 'x-admin': admin }), ...(voter && { 'x-voter': voter }) },
    body: raw ?? (body && JSON.stringify(body)),
  }));
  return { status: res.status, headers: res.headers, data: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.arrayBuffer() };
}

const draft = (over = {}) => ({
  title: 'Ceia K', eventDate: '2099-12-24', closesAt: null, votersExpected: 3, diners: 8,
  seats: Object.fromEntries(PARTS.map((p) => [p, 1])),
  dishes: PARTS.flatMap((part) => [{ part, name: `${part} A` }, { part, name: `${part} B` }]),
  ...over,
});
async function create(over) {
  const { status, data } = await call('POST', '/polls', { body: draft(over) });
  expect(status).toBe(201);
  const path = `/polls/${data.code}`;
  const { dishes } = (await call('GET', path)).data;
  return { ...data, path, dishes, id: (name) => dishes.find((d) => d.name === name).id };
}
const vote = (poll, n, name, votes, cannotEat = []) =>
  call('PUT', `${poll.path}/ballot`, { voter: token(n), body: { name, votes, cannotEat } });

describe('criar', () => {
  it('cria com código curto e sem caracteres ambíguos', async () => {
    const poll = await create();
    expect(poll.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    expect(poll.dishes).toHaveLength(10);
    expect((await call('GET', `/polls/${poll.code.toLowerCase()}`)).status).toBe(200);
  });
  it.each([
    ['sem título', { title: ' ' }],
    ['data inexistente', { eventDate: '2026-02-30' }],
    ['parte desconhecida', { dishes: [{ part: 'lanche', name: 'X' }] }],
    ['parte sem prato', { dishes: [{ part: 'entrada', name: 'X' }] }],
    ['vagas negativas', { seats: { entrada: -1 } }],
    ['ninguém para votar', { votersExpected: 0 }],
    ['encerramento no passado', { closesAt: '2020-01-01T00:00:00.000Z' }],
    ['encerramento depois da ceia', { closesAt: '2099-12-27T00:00:00.000Z' }],
    ['prato repetido na mesma parte', { dishes: [...PARTS.map((p) => ({ part: p, name: 'X' })), { part: 'entrada', name: ' x ' }] }],
    ['encerramento inválido', { closesAt: 'amanhã' }],
  ])('recusa %s', async (_, over) => {
    const r = await call('POST', '/polls', { body: draft(over) });
    expect(r.status).toBe(400);
    expect(r.data.error).toBeTruthy();
  });
  it('aceita parte sem prato quando ela tem zero vagas', async () => {
    const seats = { entrada: 1, primeiro: 0, segundo: 0, sobremesa: 0, bebidas: 0 };
    await create({ seats, dishes: [{ part: 'entrada', name: 'X' }] });
  });
  it('repetir a criação depois de perder a resposta devolve a mesma votação', async () => {
    const body = draft({ adminToken: 'k'.repeat(48) });
    const [a, b] = [await call('POST', '/polls', { body }), await call('POST', '/polls', { body })];
    expect(b.data).toEqual(a.data);
    expect(a.data.adminToken).toBe(body.adminToken);
    expect((await call('POST', '/polls', { body: draft({ adminToken: 'curto' }) })).status).toBe(400);
  });
  it('recusa corpo que não é JSON, e código inexistente dá 404', async () => {
    expect((await call('POST', '/polls', { raw: '{' })).status).toBe(400);
    expect((await call('POST', '/polls', { raw: 'null' })).status).toBe(400);
    expect((await call('GET', '/polls/ZZZZZZ')).status).toBe(404);
  });
});

describe('votar', () => {
  it('conta a participação sem revelar o placar antes do fim', async () => {
    const poll = await create();
    const before = (await call('GET', poll.path)).data;
    expect((await vote(poll, 1, 'Ana', [poll.id('entrada A')], [poll.id('entrada B')])).status).toBe(200);
    for (const admin of [undefined, poll.adminToken]) {
      const { data } = await call('GET', poll.path, { admin, voter: token(2) });
      expect(data.voters).toEqual([{ id: expect.any(String), name: 'Ana' }]);
      // Fora a lista de nomes, nada muda na resposta quando alguém vota.
      expect({ ...data, voters: [], isAdmin: false }).toEqual(before);
    }
  });
  it('a mesma pessoa troca o voto sem contar duas vezes', async () => {
    const poll = await create();
    await vote(poll, 1, 'Ana', [poll.id('entrada A')]);
    await vote(poll, 1, 'Ana', [poll.id('entrada B')]);
    const mine = (await call('GET', poll.path, { voter: token(1) })).data.me;
    expect(mine).toEqual({ name: 'Ana', votes: [poll.id('entrada B')], cannotEat: [] });
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    const { data } = await call('GET', poll.path);
    expect(data.voters).toHaveLength(1);
    expect(data.results.entrada.dishes.map((d) => [d.name, d.votes])).toEqual([['entrada B', 1], ['entrada A', 0]]);
  });
  it('nome repetido em outro aparelho é recusado, mesmo com acento ou maiúscula', async () => {
    const poll = await create();
    await vote(poll, 1, 'Vó Zélia', []);
    expect((await vote(poll, 2, ' vo  zelia ', [])).status).toBe(409);
  });
  it('Vovó e Vovô são duas pessoas', async () => {
    const poll = await create();
    expect((await vote(poll, 1, 'Vovó', [])).status).toBe(200);
    expect((await vote(poll, 2, 'Vovô', [])).status).toBe(200);
    expect((await vote(poll, 3, 'vovo', [])).status).toBe(409);
    await vote(poll, 4, 'Antônio', []);
    expect((await vote(poll, 5, 'antonio', [])).status).toBe(409);
  });
  it('recusa prato de outra votação, voto e restrição no mesmo prato, e token curto', async () => {
    const [a, b] = [await create(), await create()];
    expect((await vote(a, 1, 'Ana', [b.id('entrada A')])).status).toBe(400);
    expect((await vote(a, 1, 'Ana', [a.id('entrada A')], [a.id('entrada A')])).status).toBe(400);
    expect((await call('PUT', `${a.path}/ballot`, { voter: 'x', body: { name: 'A', votes: [], cannotEat: [] } })).status).toBe(400);
    expect((await call('GET', a.path)).data.voters).toEqual([]);
  });
  it('ids repetidos contam uma vez', async () => {
    const poll = await create();
    const id = poll.id('entrada A');
    await vote(poll, 1, 'Ana', [id, id]);
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    expect((await call('GET', poll.path)).data.results.entrada.dishes[0].votes).toBe(1);
  });
  it('não aceita voto depois de encerrada', async () => {
    const poll = await create();
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    expect((await vote(poll, 1, 'Ana', [])).status).toBe(409);
  });
  it('encerra sozinha na hora marcada', async () => {
    const poll = await create({ closesAt: new Date(Date.now() + 300).toISOString() });
    expect((await call('GET', poll.path)).data.status).toBe('open');
    await new Promise((r) => setTimeout(r, 350));
    expect((await call('GET', poll.path)).data.status).toBe('closed');
    expect((await vote(poll, 1, 'Ana', [])).status).toBe(409);
  });
  it('organizador remove um voto e o nome fica livre', async () => {
    const poll = await create();
    await vote(poll, 1, 'Ana', [poll.id('entrada A')]);
    const [{ id }] = (await call('GET', poll.path)).data.voters;
    expect((await call('DELETE', `${poll.path}/voters/${id}`)).status).toBe(403);
    expect((await call('DELETE', `${poll.path}/voters/${id}`, { admin: poll.adminToken })).status).toBe(200);
    expect((await vote(poll, 2, 'Ana', [])).status).toBe(200);
  });
});

describe('organizador', () => {
  it('só o link de organizador altera a votação', async () => {
    const [a, b] = [await create(), await create()];
    for (const admin of [undefined, 'errado', b.adminToken]) {
      expect((await call('POST', `${a.path}/close`, { admin })).status).toBe(403);
      expect((await call('PATCH', a.path, { admin, body: { diners: 9 } })).status).toBe(403);
      expect((await call('POST', `${a.path}/reopen`, { admin, body: { closesAt: null } })).status).toBe(403);
      expect((await call('PUT', `${a.path}/menu`, { admin, body: { dishes: [] } })).status).toBe(403);
      expect((await call('POST', `${a.path}/dishes`, { admin, body: { part: 'entrada', name: 'X' } })).status).toBe(403);
      expect((await call('PATCH', `${a.path}/dishes/${a.dishes[0].id}`, { admin, body: { name: 'X' } })).status).toBe(403);
    }
    expect((await call('PATCH', `${a.path}/dishes/${b.dishes[0].id}`, { admin: a.adminToken, body: { name: 'X' } })).status).toBe(404);
  });
  it('empate fica em aberto até o organizador escolher', async () => {
    const poll = await create();
    const [a, b] = [poll.id('sobremesa A'), poll.id('sobremesa B')];
    await vote(poll, 1, 'Ana', [a]);
    await vote(poll, 2, 'Bia', [b], [a]);
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    let { data } = await call('GET', poll.path);
    expect(data.results.sobremesa.tied.sort()).toEqual([a, b].sort());
    expect(data.menu).toEqual([]);
    expect(data.results.sobremesa.dishes.find((d) => d.id === a).cannotEat).toEqual(['Bia']);
    expect((await call('PUT', `${poll.path}/menu`, { admin: poll.adminToken, body: { dishes: [b] } })).status).toBe(200);
    ({ data } = await call('GET', poll.path));
    expect(data.menu).toEqual([b]);
  });
  it('reabrir volta a esconder o placar e descarta o cardápio escolhido', async () => {
    const poll = await create();
    await vote(poll, 1, 'Ana', [poll.id('entrada A')]);
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    await call('PUT', `${poll.path}/menu`, { admin: poll.adminToken, body: { dishes: [poll.id('entrada B')] } });
    expect((await call('POST', `${poll.path}/reopen`, { admin: poll.adminToken, body: { closesAt: null } })).status).toBe(200);
    expect((await call('GET', poll.path)).data).toMatchObject({ status: 'open', results: null, menu: [] });
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    expect((await call('GET', poll.path)).data.menu).toEqual([poll.id('entrada A')]);
  });
  it('não define cardápio com a votação aberta', async () => {
    const poll = await create();
    expect((await call('PUT', `${poll.path}/menu`, { admin: poll.adminToken, body: { dishes: [] } })).status).toBe(409);
  });
  it('inclui prato esquecido enquanto está aberta', async () => {
    const poll = await create();
    expect((await call('POST', `${poll.path}/dishes`, { admin: poll.adminToken, body: { part: 'entrada', name: 'Patê' } })).status).toBe(201);
    // Conexão ruim: repetir o pedido não duplica o prato.
    expect((await call('POST', `${poll.path}/dishes`, { admin: poll.adminToken, body: { part: 'entrada', name: 'pate' } })).status).toBe(409);
    expect((await call('GET', poll.path)).data.dishes.filter((d) => d.name === 'Patê')).toHaveLength(1);
  });
});

describe('receitas', () => {
  const recipe = { servings: 4, ingredients: '1 kg de peru', steps: 'Assar.', prepDays: 2, prepNote: 'Temperar' };
  async function cooked() {
    const poll = await create();
    const id = poll.id('segundo A');
    await vote(poll, 1, 'Ana', [id]);
    await call('POST', `${poll.path}/close`, { admin: poll.adminToken });
    expect((await call('PATCH', `${poll.path}/dishes/${id}`, { admin: poll.adminToken, body: recipe })).status).toBe(200);
    return { poll, id };
  }
  it('gera lista e cronograma só do cardápio, para o número de pessoas', async () => {
    const { poll } = await cooked();
    await call('PATCH', `${poll.path}/dishes/${poll.id('segundo B')}`, { admin: poll.adminToken, body: { ingredients: '9 kg de chester', servings: 4 } });
    const { data } = await call('GET', poll.path);
    expect(data.shopping).toEqual([{ key: 'peru', item: 'peru', amount: '2 kg', note: '', dishes: ['segundo A'] }]);
    expect(data.schedule.map((d) => d.date)).toEqual(['2099-12-21', '2099-12-22', '2099-12-24']);
  });
  it('mudar o número de pessoas e a data refaz a lista e o cronograma', async () => {
    const { poll } = await cooked();
    const patch = (body) => call('PATCH', poll.path, { admin: poll.adminToken, body });
    expect((await patch({ diners: 14, eventDate: '2099-12-25' })).status).toBe(200);
    const { data } = await call('GET', poll.path);
    expect(data.shopping[0].amount).toBe('3,5 kg');
    expect(data.schedule.at(-1).date).toBe('2099-12-25');
    expect(data.votersExpected).toBe(3);
    for (const body of [{}, { diners: 0 }, { eventDate: '2099-02-30' }]) expect((await patch(body)).status).toBe(400);
    expect((await patch({ closesAt: '2099-12-20T20:00:00.000Z' })).status).toBe(409);
  });
  it('muda o prazo com a votação aberta, sem passar do dia da ceia', async () => {
    const poll = await create({ closesAt: '2099-12-20T20:00:00.000Z' });
    const patch = (body) => call('PATCH', poll.path, { admin: poll.adminToken, body });
    expect((await patch({ closesAt: '2099-12-21T20:00:00.000Z', votersExpected: 5 })).status).toBe(200);
    expect((await call('GET', poll.path)).data).toMatchObject({ closesAt: '2099-12-21T20:00:00.000Z', votersExpected: 5, status: 'open' });
    expect((await patch({ closesAt: '2099-12-30T20:00:00.000Z' })).status).toBe(400);
    expect((await patch({ eventDate: '2099-12-10' })).status).toBe(400);
  });
  it('não deixa dois pratos com o mesmo nome na mesma parte ao renomear', async () => {
    const poll = await create();
    const rename = (name) => call('PATCH', `${poll.path}/dishes/${poll.id('entrada A')}`, { admin: poll.adminToken, body: { name } });
    expect((await rename('Entrada b')).status).toBe(409);
    expect((await rename('ENTRADA A')).status).toBe(200);
  });
  it('editar só o nome preserva a receita', async () => {
    const { poll, id } = await cooked();
    await call('PATCH', `${poll.path}/dishes/${id}`, { admin: poll.adminToken, body: { name: 'Peru' } });
    expect((await call('GET', poll.path)).data.dishes.find((d) => d.id === id)).toMatchObject({ name: 'Peru', ...recipe });
  });
  it('recusa porções e antecedência inválidas', async () => {
    const { poll, id } = await cooked();
    for (const body of [{ servings: 0 }, { servings: 1.5 }, { prepDays: -1 }, { prepDays: 30 }, { name: '' }]) {
      expect((await call('PATCH', `${poll.path}/dishes/${id}`, { admin: poll.adminToken, body })).status).toBe(400);
    }
  });
  it('a votação do ano seguinte herda receita e foto', async () => {
    const { poll, id } = await cooked();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    expect((await call('PUT', `${poll.path}/dishes/${id}/photo`, { admin: poll.adminToken, raw: jpeg })).status).toBe(200);
    const next = await create({ copyFrom: poll.code, dishes: PARTS.map((part) => ({ part, name: part, ...(part === 'segundo' && { sourceId: id }) })) });
    const dish = next.dishes.find((d) => d.part === 'segundo');
    expect(dish).toMatchObject({ name: 'segundo', hasPhoto: true, ...recipe });
    expect(new Uint8Array((await call('GET', `/photos/${dish.id}`)).data)).toEqual(jpeg);
  });
  it('não copia receita de votação cujo código não foi informado', async () => {
    const { id } = await cooked();
    const other = await create();
    const dishes = PARTS.map((part) => ({ part, name: part, ...(part === 'segundo' && { sourceId: id }) }));
    expect((await call('POST', '/polls', { body: draft({ copyFrom: other.code, dishes }) })).status).toBe(400);
  });
});

describe('fotos', () => {
  it('foto trocada aparece na hora, e foto igual não é baixada de novo', async () => {
    const poll = await create();
    const { id } = poll.dishes[0];
    const put = (n) => call('PUT', `${poll.path}/dishes/${id}/photo`, { admin: poll.adminToken, raw: new Uint8Array([0xff, 0xd8, 0xff, n]) });
    const get = (etag) => exports.default.fetch(new Request(`https://ceia.test/api/photos/${id}`, { headers: etag ? { 'if-none-match': etag } : {} }));
    await put(1);
    const first = await get();
    expect(first.headers.get('cache-control')).toContain('no-cache');
    const etag = first.headers.get('etag');
    expect((await get(etag)).status).toBe(304);
    await put(2);
    expect((await get(etag)).status).toBe(200);
  });
  it('só aceita JPEG pequeno', async () => {
    const poll = await create();
    const path = `${poll.path}/dishes/${poll.dishes[0].id}/photo`;
    const big = new Uint8Array(400_001); big.set([0xff, 0xd8, 0xff]);
    expect((await call('PUT', path, { raw: new Uint8Array([0xff, 0xd8, 0xff]) })).status).toBe(403);
    expect((await call('PUT', path, { admin: poll.adminToken, raw: '<svg onload=alert(1)>' })).status).toBe(400);
    expect((await call('PUT', path, { admin: poll.adminToken, raw: big })).status).toBe(413);
    expect((await call('GET', `/photos/${poll.dishes[0].id}`)).status).toBe(404);
  });
});
