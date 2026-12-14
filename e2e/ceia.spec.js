import { expect, test } from '@playwright/test';

const PARTS = ['entrada', 'primeiro', 'segundo', 'sobremesa', 'bebidas'];
const LABELS = ['Entrada', 'Prato principal', 'Acompanhamentos', 'Sobremesa', 'Bebidas'];

async function makePoll(request) {
  const res = await request.post('/api/polls', { data: {
    title: 'Ceia K', eventDate: '2099-12-24', closesAt: null, votersExpected: 4, diners: 8,
    seats: Object.fromEntries(PARTS.map((p) => [p, 1])),
    dishes: LABELS.flatMap((l, i) => [{ part: PARTS[i], name: `${l} A` }, { part: PARTS[i], name: `${l} B` }]),
  } });
  expect(res.status()).toBe(201);
  const poll = await res.json();
  const admin = { 'x-admin': poll.adminToken };
  return {
    ...poll, url: `/v/${poll.code}`, admin,
    adminUrl: (screen) => `/v/${poll.code}/${screen}#org=${poll.adminToken}`,
    get: async () => (await request.get(`/api/polls/${poll.code}`)).json(),
    vote: (name, ids) => request.put(`/api/polls/${poll.code}/ballot`, { headers: { 'x-voter': name.padEnd(32, '0') }, data: { name, votes: ids, cannotEat: [] } }),
    close: () => request.post(`/api/polls/${poll.code}/close`, { headers: admin }),
  };
}
const heading = (page, name) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const choose = (page, dish) => page.locator('.pick', { hasText: dish }).getByRole('checkbox').check();
async function start(page, name) {
  await page.getByLabel('Qual é o seu nome?').fill(name);
  await page.getByRole('button', { name: 'Começar a votar' }).click();
}
async function voteAll(page, letter) {
  for (const [i, label] of LABELS.entries()) {
    await heading(page, label);
    await choose(page, `${label} ${letter}`);
    await page.getByRole('button', { name: i < 4 ? 'Próxima parte' : 'Enviar meus votos' }).click();
  }
  await expect(page.getByText('Voto registrado')).toBeVisible();
}

test('cria pela tela inicial e entra pelo código', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Criar nova votação' }).click();
  const names = page.getByLabel('Nome do prato');
  for (let i = 0; i < 10; i += 2) await names.nth(i).fill(`Prato ${i}`);
  await page.getByRole('button', { name: 'Criar votação' }).click();
  await heading(page, 'Votação criada');
  const code = await page.locator('p.code').textContent();
  await page.goto('/');
  await page.getByRole('button', { name: 'Tenho um código' }).click();
  await page.getByLabel('Código da votação').fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Entrar na votação' }).click();
  await expect(page.getByLabel('Qual é o seu nome?')).toBeVisible();
});

test('na tela inicial, o campo do código só aparece ao tocar em "Tenho um código"', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header.top')).toHaveText('O que vai ter na ceia?');
  await expect(page).toHaveTitle('O que vai ter na ceia?');
  expect((await page.getByRole('heading', { level: 1 }).boundingBox()).height).toBeLessThan(2); // só para leitor de tela: a faixa já mostra
  await expect(page.getByText('A família decide')).toHaveCount(0);
  await expect(page.getByText('Cada um vota nos pratos')).toHaveCount(0);
  const create = page.getByRole('link', { name: 'Criar nova votação' });
  const open = page.getByRole('button', { name: 'Tenho um código' });
  const look = (el) => el.evaluate((n) => { const c = getComputedStyle(n); return [c.backgroundColor, c.color, c.fontSize, c.fontWeight, n.offsetWidth, n.offsetHeight]; });
  expect(await look(open)).toEqual(await look(create));

  const input = page.getByLabel('Código da votação');
  await expect(input).toBeHidden();
  await expect(page.getByRole('button', { name: 'Entrar na votação' })).toBeHidden();
  await open.click();
  await expect(input).toBeFocused();
  await expect(page.getByRole('button', { name: 'Entrar na votação' })).toBeVisible();
  await input.fill('ABC234');
  await open.click();
  await expect(input).toBeHidden();
  await open.click();
  await expect(input).toHaveValue('ABC234');
});

test('a ilustração da tela inicial carrega e fica centralizada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  const art = page.locator('img.hero');
  await expect.poll(() => art.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  const box = await art.boundingBox();
  expect(Math.abs(box.x + box.width / 2 - 195)).toBeLessThan(1);
  await expect(page.getByRole('button', { name: 'Tenho um código' })).toBeInViewport({ ratio: 1 });
});

test('duas pessoas votam no mesmo celular e cada uma muda o próprio voto', async ({ page, request }) => {
  const poll = await makePoll(request);
  await page.goto(poll.url);
  await start(page, 'Ana');
  await voteAll(page, 'A');
  await page.goto(poll.url);
  await page.getByLabel('Outra pessoa vai votar?').fill('Vó Maria');
  await page.getByRole('button', { name: 'Votar por outra pessoa' }).click();
  await voteAll(page, 'B');
  expect((await poll.get()).voters.map((v) => v.name)).toEqual(['Ana', 'Vó Maria']);

  await page.goto(poll.url);
  await page.getByRole('button', { name: 'Mudar o voto de Ana' }).click();
  await expect(page.locator('.pick', { hasText: 'Entrada A' }).getByRole('checkbox')).toBeChecked();
  await voteAll(page, 'B');
  await poll.close();
  const { results, voters } = await poll.get();
  expect(voters).toHaveLength(2);
  expect(results.entrada.dishes.map((d) => [d.name, d.votes])).toEqual([['Entrada B', 2], ['Entrada A', 1]]);
});

test('voltar do celular e recarregar não perdem as escolhas', async ({ page, request }) => {
  const poll = await makePoll(request);
  await page.goto(poll.url);
  await start(page, 'Ana');
  await choose(page, 'Entrada A');
  await page.getByRole('button', { name: 'Próxima parte' }).click();
  await heading(page, 'Prato principal');
  await choose(page, 'Prato principal B');
  await page.goBack();
  await heading(page, 'Entrada');
  await expect(page.locator('.pick', { hasText: 'Entrada A' }).getByRole('checkbox')).toBeChecked();
  await page.goForward();
  await page.reload();
  await heading(page, 'Prato principal');
  await expect(page.locator('.pick', { hasText: 'Prato principal B' }).getByRole('checkbox')).toBeChecked();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await heading(page, 'Entrada');
});

test('nome repetido é avisado antes de votar', async ({ page, request }) => {
  const poll = await makePoll(request);
  await poll.vote('José', []);
  await page.goto(poll.url);
  await start(page, 'jose');
  await expect(page.getByRole('alert')).toContainText('já votou');
  await heading(page, 'Ceia K');
});

test('salvar uma receita preserva a outra que está sendo escrita, mesmo recarregando', async ({ page, request }) => {
  const poll = await makePoll(request);
  await poll.vote('Ana', [poll.dishes[0].id, poll.dishes[2].id]);
  await poll.close();
  await page.goto(poll.adminUrl('receitas'));
  const editor = (name) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });
  for (const name of ['Entrada A', 'Prato principal A']) {
    await editor(name).locator('summary').click();
    await editor(name).getByLabel('Ingredientes').fill(`1 kg de ${name}`);
    await editor(name).getByLabel('quantas porções').fill('4');
  }
  await editor('Entrada A').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Entrada A: salvo')).toBeVisible();
  await expect(editor('Prato principal A').getByLabel('Ingredientes')).toHaveValue('1 kg de Prato principal A');
  await page.reload();
  await expect(editor('Prato principal A').getByLabel('Ingredientes')).toHaveValue('1 kg de Prato principal A');
});

test('a receita é editada dentro dela mesma, sem repetir o nome do prato', async ({ page, request }) => {
  const poll = await makePoll(request);
  const [a, , b] = poll.dishes;
  await poll.vote('Ana', [a.id, b.id]);
  await poll.close();
  await request.patch(`/api/polls/${poll.code}/dishes/${a.id}`, { headers: poll.admin, data: { ingredients: '1 kg de peru', servings: 4 } });
  await page.goto(poll.adminUrl('receitas'));
  const ready = page.locator('article', { has: page.getByRole('heading', { name: 'Entrada A' }) });
  const empty = page.locator('article', { has: page.getByRole('heading', { name: 'Prato principal A' }) });
  await expect(page.locator('details')).toHaveCount(2);
  await expect(page.locator('article details')).toHaveCount(2); // nenhum cartão solto fora da receita
  for (const card of [ready, empty]) {
    await expect(card.locator('summary > :not(.sr)')).toHaveText('editar');
    // Discreto, no canto superior direito, sem cobrir o nome.
    const [c, e, n] = [await card.boundingBox(), await card.locator('summary').boundingBox(), await card.getByRole('heading').boundingBox()];
    expect(e.y - c.y).toBeLessThan(20);
    expect(c.x + c.width - e.x - e.width).toBeLessThan(20);
    expect(n.x + n.width).toBeLessThanOrEqual(e.x);
    expect(await card.locator('summary').evaluate((s) => getComputedStyle(s).borderTopWidth)).toBe('0px');
  }

  const text = ready.locator('.pre', { hasText: '1 kg de peru' });
  await expect(text).toBeVisible();
  await ready.locator('summary').click();
  await expect(text).toBeHidden(); // o texto vira o formulário, sem aparecer duas vezes
  await ready.getByLabel('Ingredientes').fill('2 kg de peru');
  await expect(ready.locator('summary')).toBeHidden();
  const close = ready.getByRole('button', { name: 'Fechar edição' });
  const y = async (el) => (await el.boundingBox()).y;
  expect(await y(close)).toBeGreaterThan(await y(ready.getByRole('button', { name: 'Salvar' }))); // é o último do formulário
  await close.click();
  await expect(ready.locator('summary')).toBeFocused();
  await expect(text).toBeVisible();
  await ready.locator('summary').click();
  await expect(ready.getByLabel('Ingredientes')).toHaveValue('2 kg de peru');
  await ready.getByRole('button', { name: 'Salvar' }).click();
  await expect(ready.locator('.pre', { hasText: '2 kg de peru' })).toBeVisible();
  await expect(ready.getByLabel('Ingredientes')).toBeHidden();

  // Impresso, sai a receita, mesmo com a edição aberta.
  await ready.locator('summary').click();
  await page.emulateMedia({ media: 'print' });
  await expect(ready.locator('.pre', { hasText: '2 kg de peru' })).toBeVisible();
  await expect(ready.locator('details')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // Quem não organiza só lê.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('article')).toHaveCount(2);
  await expect(page.locator('details')).toHaveCount(0);
});

test('editar uma receita longa mostra o começo do formulário', async ({ page, request }) => {
  const poll = await makePoll(request);
  const [a] = poll.dishes;
  await poll.vote('Ana', [a.id]);
  await poll.close();
  await request.patch(`/api/polls/${poll.code}/dishes/${a.id}`, { headers: poll.admin, data: { ingredients: '1 kg de peru', servings: 4, steps: 'Mexa.\n'.repeat(80) } });
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(poll.adminUrl('receitas'));
  await page.locator('summary').waitFor();
  await page.evaluate(() => { document.documentElement.style.overflowAnchor = 'none'; }); // navegadores que não compensam a rolagem
  await page.evaluate(() => scrollTo(0, 250));
  await page.locator('summary').click();
  await expect(page.getByRole('heading', { name: 'Entrada A' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Nome')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Fechar edição' }).click();
  await expect(page.getByRole('heading', { name: 'Entrada A' })).toBeInViewport({ ratio: 1 });
});

test('página antiga de organizador não apaga receita salva em outro aparelho', async ({ page, request }) => {
  const poll = await makePoll(request);
  const { id } = poll.dishes[0];
  await poll.vote('Ana', [id]);
  await poll.close();
  await page.goto(poll.adminUrl('receitas'));
  await page.locator('summary').click();
  await request.patch(`/api/polls/${poll.code}/dishes/${id}`, { headers: poll.admin, data: { ingredients: '1 kg de peru', servings: 4 } });
  await page.getByLabel('Modo de preparo').fill('Assar.');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('salvo')).toBeVisible();
  expect((await poll.get()).dishes[0]).toMatchObject({ ingredients: '1 kg de peru', servings: 4, steps: 'Assar.' });
});

test('link de organizador errado não troca o certo', async ({ page, request }) => {
  const poll = await makePoll(request);
  await page.goto(poll.adminUrl('acompanhar'));
  await expect(page.getByRole('heading', { name: 'Você organiza' })).toBeVisible();
  expect(page.url()).not.toContain('org=');
  await page.goto('/');
  await page.goto(`${poll.url}/acompanhar#org=${poll.adminToken.slice(0, 20)}`);
  await expect(page.getByRole('heading', { name: 'Você organiza' })).toBeVisible();
});

test('desempate, lista de compras e itens marcados', async ({ page, request }) => {
  const poll = await makePoll(request);
  const [a, b] = poll.dishes;
  await poll.vote('Ana', [a.id]);
  await poll.vote('Bia', [b.id]);
  await poll.close();
  await page.goto(poll.adminUrl('acompanhar'));
  await expect(page.getByText('Empate em Entrada')).toBeVisible();
  const row = page.locator('label.check', { hasText: 'Entrada B' });
  await row.getByRole('checkbox').check();
  expect(await row.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe('none');
  await page.getByRole('button', { name: 'Salvar cardápio' }).click();
  await expect(page.getByText('Cardápio fechado')).toBeVisible();

  const recipe = (ingredients) => request.patch(`/api/polls/${poll.code}/dishes/${b.id}`, { headers: poll.admin, data: { ingredients, servings: 4 } });
  await recipe('1 kg de batata\n1 limão');
  await page.getByRole('link', { name: 'Compras' }).click();
  const potato = page.locator('label.check', { hasText: 'batata' });
  const lemon = page.locator('label.check', { hasText: 'limão' });
  await expect(potato).toContainText('2 kg');
  await potato.getByRole('checkbox').check();
  await lemon.getByRole('checkbox').check();
  await recipe('2 kg de batata\n1 limão');
  await page.reload();
  // A quantidade de batata mudou: precisa comprar mais.
  await expect(potato.getByRole('checkbox')).not.toBeChecked();
  await expect(lemon.getByRole('checkbox')).toBeChecked();
});

test('duas abas no mesmo celular não misturam os votos', async ({ page, context, request }) => {
  const poll = await makePoll(request);
  await page.goto(poll.url);
  await start(page, 'Rosa');
  await choose(page, 'Entrada A');
  const other = await context.newPage();
  await other.goto(poll.url);
  await other.getByLabel('Outra pessoa vai votar?').fill('Jorge');
  await other.getByRole('button', { name: 'Votar por outra pessoa' }).click();
  await voteAll(other, 'B');
  await voteAll(page, 'A');
  await poll.close();
  const { voters, results } = await poll.get();
  expect(voters.map((v) => v.name).sort()).toEqual(['Jorge', 'Rosa']);
  for (const p of PARTS) expect(results[p].dishes.map((d) => d.votes)).toEqual([1, 1]);
});

test('voto pela metade continua de onde parou, depois de outra pessoa e ao editar', async ({ page, request }) => {
  const poll = await makePoll(request);
  const ticked = (dish) => expect(page.locator('.pick', { hasText: dish }).getByRole('checkbox')).toBeChecked();
  await page.goto(poll.url);
  await start(page, 'Vovó');
  await choose(page, 'Entrada A');
  await page.goto(poll.url);
  await page.getByLabel('Outra pessoa vai votar?').fill('Vovô');
  await page.getByRole('button', { name: 'Votar por outra pessoa' }).click();
  await expect(page.locator('.pick', { hasText: 'Entrada A' }).getByRole('checkbox')).not.toBeChecked();
  await voteAll(page, 'B');
  await page.goto(poll.url);
  await page.getByRole('button', { name: 'Continuar o voto de Vovó' }).click();
  await ticked('Entrada A');
  await page.goto(poll.url);
  await page.getByRole('button', { name: 'Mudar o voto de Vovô' }).click();
  await choose(page, 'Entrada A');
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.getByRole('button', { name: 'Mudar o voto de Vovô' }).click();
  await ticked('Entrada A');
});

test('empate pendente é avisado em todas as abas e não some ao salvar sem escolher', async ({ page, request }) => {
  const poll = await makePoll(request);
  await poll.vote('Ana', [poll.dishes[0].id]);
  await poll.vote('Bia', [poll.dishes[1].id]);
  await poll.close();
  await page.goto(poll.adminUrl('compras'));
  for (const tab of ['Compras', 'Receitas', 'Preparo', 'Resultado']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await expect(page.getByText('Empate em Entrada')).toBeVisible();
  }
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await page.getByRole('button', { name: 'Salvar cardápio' }).click();
  expect(asked).toContain('Entrada');
  expect((await poll.get()).menuDecided).toBe(false);
  // Marcar e trocar de aba antes de salvar não perde a escolha.
  const box = page.locator('label.check', { hasText: 'Entrada B' }).getByRole('checkbox');
  await box.check();
  await page.getByRole('link', { name: 'Receitas' }).click();
  await page.getByRole('link', { name: 'Resultado' }).click();
  await expect(box).toBeChecked();
});

test('Enter não cria a votação antes da hora, e resposta perdida não cria duas', async ({ page }) => {
  await page.goto('/criar');
  const names = page.getByLabel('Nome do prato');
  for (let i = 0; i < 10; i += 2) await names.nth(i).fill(`Prato ${i}`);
  await names.nth(8).press('Enter');
  await heading(page, 'Nova votação');
  const codes = [];
  let first = true;
  await page.route('**/api/polls', async (route) => {
    const res = await route.fetch();
    codes.push((await res.json()).code);
    if (first) { first = false; return route.abort(); }
    return route.fulfill({ response: res });
  });
  await page.getByRole('button', { name: 'Criar votação' }).click();
  await expect(page.getByText('Sem conexão')).toBeVisible();
  await page.getByRole('button', { name: 'Criar votação' }).click();
  await heading(page, 'Votação criada');
  expect(codes[0]).toBe(codes[1]);
});

test('votação encerrada no meio do voto leva ao resultado', async ({ page, request }) => {
  const poll = await makePoll(request);
  await page.goto(poll.url);
  await start(page, 'Ana');
  await poll.close();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Próxima parte' }).click();
  await page.getByRole('button', { name: 'Enviar meus votos' }).click();
  await heading(page, 'Ninguém votou');
  await expect(page.getByRole('status')).toContainText('encerrou');
});

test('aceita o link colado no campo do código', async ({ page, request, baseURL }) => {
  const poll = await makePoll(request);
  await page.goto('/');
  await page.getByRole('button', { name: 'Tenho um código' }).click();
  await page.getByLabel('Código da votação').fill(`Vote nos pratos: ${baseURL}${poll.url}`);
  await page.getByRole('button', { name: 'Entrar na votação' }).click();
  await expect(page.getByLabel('Qual é o seu nome?')).toBeVisible();
});

test('organizador muda quantos vão comer e a lista acompanha', async ({ page, request }) => {
  const poll = await makePoll(request);
  const { id } = poll.dishes[0];
  await poll.vote('Ana', [id]);
  await request.patch(`/api/polls/${poll.code}/dishes/${id}`, { headers: poll.admin, data: { ingredients: '1 kg de peru', servings: 4 } });
  await page.goto(poll.adminUrl('acompanhar')); // também existe com a votação aberta
  await expect(page.getByText('Mudar pessoas e datas')).toBeVisible();
  await poll.close();
  await page.goto(`${poll.url}/compras`);
  await expect(page.locator('label.check')).toContainText('2 kg');
  await page.getByText('Mudar pessoas e datas').click();
  await page.getByLabel('Quantos vão comer?').fill('12');
  await page.getByRole('button', { name: 'Salvar mudanças' }).click();
  await expect(page.locator('label.check')).toContainText('3 kg');
});

test('não dá para digitar no meio do salvamento e perder o texto', async ({ page, request }) => {
  const poll = await makePoll(request);
  await poll.vote('Ana', [poll.dishes[0].id]);
  await poll.close();
  await page.goto(poll.adminUrl('receitas'));
  await page.locator('summary', { hasText: 'Entrada A' }).click();
  await page.getByLabel('Uma frase').fill('Boa');
  let release;
  await page.route('**/dishes/*', async (route) => { await new Promise((r) => { release = r; }); await route.continue(); });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('details form')).toHaveAttribute('inert', '');
  release();
  await expect(page.getByText('salvo')).toBeVisible();
});

test('escolha antiga do cardápio não esconde a que foi salva em outro aparelho', async ({ page, request }) => {
  const poll = await makePoll(request);
  await poll.vote('Ana', [poll.dishes[0].id]);
  await poll.close();
  await page.goto(poll.adminUrl('acompanhar'));
  await page.locator('label.check', { hasText: 'Entrada B' }).getByRole('checkbox').check();
  await request.put(`/api/polls/${poll.code}/menu`, { headers: poll.admin, data: { dishes: [poll.dishes[2].id] } });
  await page.reload();
  await expect(page.locator('label.check', { hasText: 'Prato principal A' }).getByRole('checkbox')).toBeChecked();
  await expect(page.locator('label.check', { hasText: 'Entrada B' }).getByRole('checkbox')).not.toBeChecked();
});
