import { PARTS, api, busy, day, device, h, localDate, localMinute, moment, newToken, people, remember, shrink, toast, update } from './lib.js';
import { sameName } from './names.js';

const root = document.getElementById('app');
const SITE = 'O que vai ter na ceia?';
let stopRefresh = () => {};

function show(title, ...nodes) {
  document.title = title === 'Início' ? SITE : `${title} · ${SITE}`;
  root.replaceChildren(...nodes.flat(Infinity).filter(Boolean));
}
function go(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({ inner: !replace || !!history.state?.inner }, '', path);
  return render().then(() => { scrollTo(0, 0); root.focus({ preventScroll: true }); });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a || a.origin !== location.origin || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(a.pathname + a.hash);
});
addEventListener('popstate', () => render());

const link = (code, path = '') => `${location.origin}/v/${code}${path}`;
const errorBox = () => h('p', { class: 'error', role: 'alert' });
const field = (label, input, hint) => h('label', {}, label, hint && h('span', { class: 'muted small' }, ` ${hint}`), input);
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copiado.'); } catch { prompt('Copie o link:', text); }
}
const photo = (d) => d.hasPhoto && h('img', { class: 'plate', src: `/api/photos/${d.id}`, alt: '', loading: 'lazy' });

// Aceita o código ou o link inteiro, colado do WhatsApp.
function readCode(text) {
  const found = text.match(/\/v\/([a-z0-9]{6})/i)?.[1] ?? text.replace(/[\s-]/g, '');
  return { code: found.toUpperCase(), org: text.match(/#org=[\w-]+/)?.[0] ?? '' };
}

// ---------- início ----------
function home() {
  const error = errorBox();
  const input = h('input', { class: 'code', name: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, required: true });
  const button = h('button', { class: 'wide' }, 'Entrar na votação');
  const saved = Object.entries(device().polls).reverse();
  const form = h('form', {
    class: 'card stack', id: 'entrar', hidden: true, onsubmit: (e) => {
      e.preventDefault();
      busy(button, error, async () => {
        const { code, org } = readCode(input.value);
        await api('GET', `/polls/${encodeURIComponent(code)}`, { code });
        go(org ? `/v/${code}/acompanhar${org}` : `/v/${code}`);
      });
    },
  }, field('Código da votação', input), error, button);
  const open = h('button', {
    class: 'primary wide', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'entrar', onclick: () => {
      form.hidden = !form.hidden;
      open.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) input.focus();
    },
  }, 'Tenho um código');
  show('Início',
    h('h1', { class: 'sr' }, SITE),
    h('img', { class: 'hero', src: '/ceia.webp', alt: '', width: 1300, height: 1095 }),
    h('div', { class: 'home' },
      h('a', { class: 'btn primary wide', href: '/criar' }, 'Criar nova votação'),
      open, form),
    saved.length > 0 && [
      h('h2', {}, 'Suas votações'),
      h('ul', { class: 'list' }, saved.map(([code, p]) => h('li', {}, h('a', { href: `/v/${code}/acompanhar` }, p.title ?? code), p.admin && h('span', { class: 'tag' }, 'você organiza')))),
    ]);
}

// ---------- criar ----------
function createScreen() {
  const now = new Date();
  const year = now.getFullYear() + (now.getMonth() === 11 && now.getDate() > 24 ? 1 : 0);
  const close = new Date(year, 11, 20, 20);
  const fallback = new Date(+now + 86400000);
  const draft = device().draft ?? {
    title: `Ceia de Natal ${year}`, eventDate: `${year}-12-24`, closesAt: localMinute(close > now ? close : fallback),
    votersExpected: 8, diners: 10, copyFrom: '',
    seats: { entrada: 2, primeiro: 1, segundo: 1, sobremesa: 2, bebidas: 2 },
    dishes: PARTS.flatMap(([part]) => [{ part, name: '', description: '' }, { part, name: '', description: '' }]),
  };
  const photos = new Map();
  const store = () => update((d) => { d.draft = draft; });
  // Mudou o rascunho: já não é repetição do mesmo pedido.
  const save = () => { delete draft.adminToken; store(); };
  const bind = (key, props) => h('input', { ...props, value: draft[key], required: true, oninput: (e) => { draft[key] = props.type === 'number' ? Number(e.target.value) : e.target.value; save(); } });

  const error = errorBox();
  const submit = h('button', { class: 'primary wide' }, 'Criar votação');
  const partsBox = h('div');

  function dishRow(d) {
    const input = h('input', { value: d.name, maxLength: 80, 'aria-label': 'Nome do prato', placeholder: 'Nome do prato', oninput: (e) => { d.name = e.target.value; save(); } });
    const label = h('span', {}, photos.has(d) ? 'Trocar foto' : d.photo ? 'Escolha a foto de novo' : 'Pôr foto');
    return h('div', { class: 'draft' }, input,
      h('input', { value: d.description, maxLength: 200, 'aria-label': 'Uma frase sobre o prato (opcional)', placeholder: 'Uma frase sobre ele (opcional)', oninput: (e) => { d.description = e.target.value; save(); } }),
      h('div', { class: 'row' },
        h('label', { class: 'file' }, label, h('input', {
          type: 'file', accept: 'image/*', onchange: async (e) => {
            const [file] = e.target.files;
            if (!file) return;
            try { photos.set(d, await shrink(file)); d.photo = true; save(); label.textContent = 'Foto pronta. Trocar'; } catch (err) { toast(err.message); }
          },
        })),
        h('button', { type: 'button', class: 'link', onclick: () => { draft.dishes.splice(draft.dishes.indexOf(d), 1); photos.delete(d); save(); drawParts(); } }, 'Tirar')));
  }
  function drawParts() {
    partsBox.replaceChildren(...PARTS.map(([part, label]) => {
      const rows = h('div', {}, draft.dishes.filter((d) => d.part === part).map(dishRow));
      return h('fieldset', { class: 'part' }, h('legend', {}, label),
        h('label', { class: 'seats' }, 'Quantos entram na ceia?', h('select', { onchange: (e) => { draft.seats[part] = Number(e.target.value); save(); } },
          [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: draft.seats[part] === n }, String(n))))),
        rows,
        h('button', {
          type: 'button', onclick: () => {
            const d = { part, name: '', description: '' };
            draft.dishes.push(d); save();
            const row = dishRow(d); rows.append(row); row.querySelector('input').focus();
          },
        }, 'Mais um prato'));
    }));
  }
  drawParts();

  const copyError = errorBox();
  const copyCode = h('input', { autocomplete: 'off', value: draft.copyFrom });
  const copyButton = h('button', {
    type: 'button', onclick: () => busy(copyButton, copyError, async () => {
      const { code } = readCode(copyCode.value);
      if (!code) throw new Error('Digite o código da votação anterior.');
      const old = await api('GET', `/polls/${encodeURIComponent(code)}`, { code });
      draft.copyFrom = code;
      draft.seats = old.seats;
      draft.dishes = old.dishes.map(({ id, part, name, description }) => ({ part, name, description, sourceId: id }));
      photos.clear(); save(); drawParts();
      toast(`${old.dishes.length} pratos trazidos, com receitas e fotos.`);
    }),
  }, 'Trazer os pratos');

  show('Nova votação', h('h1', {}, 'Nova votação'),
    h('p', {}, 'Agora bastam os nomes dos pratos. As receitas você só escreve depois, e só as dos vencedores.'),
    h('form', {
      // O "Ir" do teclado do celular passa ao próximo campo em vez de criar a votação pela metade.
      onkeydown: (e) => {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'file') return;
        e.preventDefault();
        if (e.target === copyCode) return void copyButton.click();
        const inputs = [...e.currentTarget.querySelectorAll('input:not([type=file])')].filter((i) => i.offsetParent);
        inputs[inputs.indexOf(e.target) + 1]?.focus();
      },
      onsubmit: (e) => {
        e.preventDefault();
        busy(submit, error, async () => {
          const kept = draft.dishes.filter((d) => d.name.trim());
          for (const [part, label] of PARTS) {
            if (draft.seats[part] > 0 && !kept.some((d) => d.part === part)) throw new Error(`${label}: coloque pelo menos um prato, ou escolha 0 em "Quantos entram na ceia?".`);
          }
          if (draft.closesAt.slice(0, 10) > draft.eventDate) throw new Error('A votação precisa encerrar até o dia da ceia.');
          draft.adminToken ??= newToken(); store();
          const made = await api('POST', '/polls', { body: { ...draft, closesAt: new Date(draft.closesAt).toISOString(), copyFrom: draft.copyFrom || undefined, dishes: kept } });
          remember(made.code, { admin: made.adminToken, title: draft.title });
          update((d) => { delete d.draft; });
          // A votação já existe: foto que falhar não pode fazer a pessoa criar outra.
          let failed = 0;
          for (const [i, d] of kept.entries()) {
            if (photos.has(d)) await api('PUT', `/polls/${made.code}/dishes/${made.dishes[i].id}/photo`, { code: made.code, raw: photos.get(d) }).catch(() => failed++);
          }
          await go(`/v/${made.code}/convite`, true);
          if (failed) toast(`${failed} foto(s) não subiram. Dá para pôr depois, editando o prato.`);
        });
      },
    },
    h('div', { class: 'stack' },
      field('Nome da ceia', bind('title', { maxLength: 80 })),
      h('div', { class: 'grid' },
        field('Dia da ceia', bind('eventDate', { type: 'date', min: localDate(now) })),
        field('Votação encerra em', bind('closesAt', { type: 'datetime-local' })),
        field('Quantos vão votar?', bind('votersExpected', { type: 'number', min: 1, max: 100, inputMode: 'numeric' })),
        field('Quantos vão comer?', bind('diners', { type: 'number', min: 1, max: 200, inputMode: 'numeric' }))),
      h('details', { class: 'card' }, h('summary', {}, 'Usar os pratos de outra votação'),
        h('div', { class: 'stack' }, field('Código da votação anterior', copyCode), copyError, h('p', { class: 'small muted' }, 'Substitui os pratos que estão abaixo.'), copyButton))),
    partsBox, h('div', { class: 'stack' }, h('br'), error, submit)));
}

// ---------- convite ----------
function shareBlock(poll) {
  const text = `Vote nos pratos da ${poll.title}: ${link(poll.code)}`;
  return h('div', { class: 'card stack' },
    h('p', {}, 'Código da votação'), h('p', { class: 'code' }, poll.code),
    h('a', { class: 'btn primary wide', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(text)}` }, 'Convidar pelo WhatsApp'),
    h('button', { class: 'wide', onclick: () => copy(link(poll.code)) }, 'Copiar link do convite'));
}
function adminLinkBlock(poll) {
  const admin = device().polls[poll.code]?.admin;
  return admin && h('div', { class: 'notice stack' },
    h('h3', {}, 'Guarde seu link de organizador'),
    h('p', {}, 'Este aparelho pode esquecer que você é quem organiza, e aí só este link resolve. Copie e mande agora para você mesmo. Não mande no grupo da família.'),
    h('button', { onclick: () => copy(`${link(poll.code, '/acompanhar')}#org=${admin}`) }, 'Copiar link de organizador'));
}
function invite(poll) {
  show('Convite', h('h1', {}, 'Votação criada. Agora chame a família.'),
    h('div', { class: 'stack' }, shareBlock(poll), adminLinkBlock(poll),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: `/v/${poll.code}` }, 'Votar também'), h('a', { class: 'btn', href: `/v/${poll.code}/acompanhar` }, 'Acompanhar'))));
}

// ---------- votar ----------
// Cada parte é uma entrada no histórico (?parte=2). O voto em andamento fica salvo no aparelho, um por
// pessoa, e cada aba guarda de quem é o voto que está nela.
const tab = {};
function tabVoter(code, token) {
  if (token) { tab[code] = token; try { sessionStorage.setItem(`ceia-${code}`, token); } catch { /* só nesta visita */ } }
  if (!tab[code]) try { tab[code] = sessionStorage.getItem(`ceia-${code}`); } catch { /* idem */ }
  return tab[code];
}
let voting = null; // { code, step } enquanto a pessoa está nas telas de voto
const stepUrl = (code, i) => `/v/${code}${i < 0 ? '' : `?parte=${i + 1}`}`;

function voteScreen(poll) {
  if (poll.status === 'closed') return go(`/v/${poll.code}/acompanhar`, true);
  const { code } = poll;
  const parts = PARTS.filter(([p]) => poll.dishes.some((d) => d.part === p));
  const known = (ids) => ids.filter((id) => poll.dishes.some((d) => d.id === id));
  const ballots = () => device().ballots[code] ?? {};
  const ballot = () => ballots()[tabVoter(code)];
  const saveBallot = (data) => update((d) => { d.ballots[code] = { ...d.ballots[code], [data.token]: data }; });
  const top = () => { scrollTo(0, 0); root.focus({ preventScroll: true }); };
  const begin = (data) => { saveBallot(data); tabVoter(code, data.token); go(stepUrl(code, 0)); };

  function nameStep() {
    const error = errorBox();
    const pending = Object.values(ballots()).filter((b) => !b.editing && (b.votes.length || b.cannotEat.length));
    const voted = (device().polls[code]?.people ?? []).filter((p) => poll.voters.some((v) => sameName(v.name, p.name)));
    const shared = voted.length + pending.length > 0;
    const input = h('input', { maxLength: 40, autocomplete: shared ? 'off' : 'given-name', required: true });
    show(poll.title, h('h1', {}, poll.title), h('p', {}, `A ceia é ${day(poll.eventDate)}.`),
      h('p', {}, `São ${parts.length} telas rápidas. Marque tudo o que você comeria.`),
      poll.closesAt && h('p', { class: 'muted' }, `Dá para votar até ${moment(poll.closesAt)}.`),
      shared && h('div', { class: 'notice stack' },
        pending.length > 0 && h('p', {}, 'Voto começado e ainda não enviado:'),
        pending.map((b) => h('button', { class: 'wide primary', onclick: () => begin(b) }, `Continuar o voto de ${b.name}`)),
        voted.length > 0 && h('p', {}, `Deste aparelho já ${voted.length === 1 ? 'votou' : 'votaram'}: ${voted.map((p) => p.name).join(', ')}.`),
        voted.map((p) => {
          const b = h('button', {
            class: 'wide', onclick: () => busy(b, null, async () => {
              const unsent = ballots()[p.token];
              if (unsent) return begin(unsent);
              const { me } = await api('GET', `/polls/${code}`, { code, voter: p.token });
              if (!me) throw new Error('Esse voto foi apagado. Vote de novo com seu nome.');
              return begin({ ...p, ...me, editing: true });
            }),
          }, `Mudar o voto de ${p.name}`);
          return b;
        })),
      h('form', {
        class: 'stack', onsubmit: (e) => {
          e.preventDefault();
          const name = input.value.trim();
          if (!name) return;
          // O mesmo token em toda tentativa: reenviar depois de uma queda não vira nome repetido.
          const same = Object.values(ballots()).find((b) => !b.editing && sameName(b.name, name));
          if (!same && poll.voters.some((v) => sameName(v.name, name))) {
            error.textContent = `${name} já votou. Se não foi você, acrescente o sobrenome. Se trocou de aparelho, peça a quem organiza para apagar o voto antigo.`;
            return;
          }
          begin(same ? { ...same, name } : { name, token: newToken(), votes: [], cannotEat: [] });
        },
      }, field(shared ? 'Outra pessoa vai votar? Qual é o nome dela?' : 'Qual é o seu nome?', input), error,
      h('button', { class: `wide ${shared ? '' : 'primary'}` }, shared ? 'Votar por outra pessoa' : 'Começar a votar')),
      h('p', {}, h('br'), h('a', { href: `/v/${code}/acompanhar` }, 'Só quero acompanhar')));
  }

  function card(d) {
    const { votes, cannotEat } = ballot();
    const yes = h('input', { type: 'checkbox', checked: votes.includes(d.id) });
    const no = h('input', { type: 'checkbox', checked: cannotEat.includes(d.id) });
    const el = h('li', {},
      h('label', { class: 'pick' }, yes, h('span', {}, h('b', {}, d.name), d.description && h('small', {}, d.description)), photo(d)),
      h('label', { class: 'deny' }, no, 'Não posso comer (alergia ou restrição)'));
    const paint = () => { el.className = `dish ${yes.checked ? 'yes' : no.checked ? 'no' : ''}`; };
    const changed = (box, other) => () => {
      if (box.checked) other.checked = false;
      const now = ballot();
      const set = (ids, on) => [...ids.filter((id) => id !== d.id), ...(on ? [d.id] : [])];
      saveBallot({ ...now, votes: set(now.votes, yes.checked), cannotEat: set(now.cannotEat, no.checked) });
      paint();
    };
    yes.addEventListener('change', changed(yes, no));
    no.addEventListener('change', changed(no, yes));
    paint();
    return el;
  }

  function partStep(i) {
    const [part, label] = parts[i];
    const last = i === parts.length - 1;
    const error = errorBox();
    const next = h('button', {
      class: 'primary', onclick: () => {
        if (!last) return go(stepUrl(code, i + 1));
        return busy(next, error, async () => {
          const { name, token, votes, cannotEat } = ballot();
          try {
            await api('PUT', `/polls/${code}/ballot`, { code, voter: token, body: { name, votes: known(votes), cannotEat: known(cannotEat) } });
          } catch (e) {
            if (e.status !== 409) throw e;
            if ((await api('GET', `/polls/${code}`, { code })).status === 'closed') {
              await go(`/v/${code}/acompanhar`, true);
              toast('A votação encerrou antes de este voto ser enviado.');
              return;
            }
            // Outra pessoa usou o mesmo nome enquanto esta votava.
            const other = prompt(`${e.message}\n\nCom que nome você quer votar?`, name)?.trim();
            if (!other || sameName(other, name)) throw e;
            saveBallot({ ...ballot(), name: other });
            throw new Error(`Nome trocado para ${other}. Toque em "Enviar meus votos" de novo.`);
          }
          update((d) => {
            const p = d.polls[code] ??= {};
            p.title = poll.title;
            p.people = [...(p.people ?? []).filter((x) => x.token !== token && !sameName(x.name, name)), { name, token }];
            delete d.ballots[code]?.[token];
          });
          await go(`/v/${code}/acompanhar`, true);
          toast('Voto registrado. Obrigado!');
        });
      },
    }, last ? 'Enviar meus votos' : 'Próxima parte');
    show(label,
      h('p', { class: 'muted' }, `${ballot().name}, parte ${i + 1} de ${parts.length}`),
      h('div', { class: 'steps', 'aria-hidden': 'true' }, parts.map((_, j) => h('i', { class: j <= i ? 'on' : '' }))),
      h('h1', {}, label), h('p', {}, 'Marque todos os que você comeria.'),
      h('ul', { class: 'list' }, poll.dishes.filter((d) => d.part === part).map(card)),
      error,
      h('div', { class: 'row end' }, h('button', { onclick: () => (history.state?.inner ? history.back() : go(stepUrl(code, i - 1), true)) }, 'Voltar'), next));
  }

  voting = {
    code,
    step() {
      const i = Number(new URLSearchParams(location.search).get('parte')) - 1;
      if (i >= 0 && parts[i] && ballot()) partStep(i);
      else {
        if (location.search) history.replaceState({}, '', stepUrl(code, -1));
        nameStep();
      }
      top();
    },
  };
  voting.step();
}

// ---------- acompanhar e resultado ----------
const bar = (value, max, label) => h('progress', { value, max: Math.max(max, 1), 'aria-label': label });

async function act(button, poll, method, path, body, done, saved) {
  await busy(button, null, async () => {
    await api(method, `/polls/${poll.code}${path}`, { code: poll.code, body });
    saved?.();
    await render();
    if (done) toast(done);
  });
}

function track(poll) {
  if (poll.status === 'closed') return result(poll);
  const n = poll.voters.length;
  const votedHere = device().polls[poll.code]?.people?.length > 0;
  const expected = Math.max(poll.votersExpected, n);
  const button = (text, fn, cls = '') => { const b = h('button', { class: cls, onclick: () => fn(b) }, text); return b; };

  show('Acompanhar', h('h1', {}, poll.title),
    h('div', { class: 'big' }, h('div', { class: 'bar-head' }, h('h3', {}, n === expected ? 'Todo mundo votou' : 'Quem já votou'), h('b', {}, `${n} de ${expected}`)), bar(n, expected, `${n} de ${expected} já votaram`)),
    h('p', {}, h('br'), 'O placar dos pratos só aparece no fim, para ninguém votar no embalo.'),
    poll.closesAt && h('p', { class: 'muted' }, `Encerra ${moment(poll.closesAt)}.`),
    n > 0 && h('ul', { class: 'names' }, poll.voters.map((v) => h('li', {}, v.name, poll.isAdmin && h('button', {
      class: 'link small', 'aria-label': `Apagar o voto de ${v.name}`,
      onclick: (e) => confirm(`Apagar o voto de ${v.name}? A pessoa poderá votar de novo.`) && act(e.target, poll, 'DELETE', `/voters/${v.id}`),
    }, 'apagar')))),
    h('p', {}, h('a', { class: `btn wide ${votedHere ? '' : 'primary'}`, href: `/v/${poll.code}` }, votedHere ? 'Mudar voto ou votar por outra pessoa' : 'Votar agora')),
    shareBlock(poll),
    poll.isAdmin && [
      h('h2', {}, 'Você organiza'),
      h('div', { class: 'stack' },
        button('Encerrar votação agora', (b) => confirm('Encerrar a votação e mostrar o resultado?') && act(b, poll, 'POST', '/close'), 'wide'),
        settings(poll), addDish(poll), h('details', { class: 'card', open: poll.dishes.some((d) => device().recipes[d.id] || photosToSend.has(d.id)) }, h('summary', {}, 'Editar pratos'), h('div', { class: 'stack' }, poll.dishes.map((d) => dishEditor(poll, d, false)))),
        adminLinkBlock(poll)),
    ]);
}

// Só envia o que mudou. Serve com a votação aberta ou encerrada.
function settings(poll) {
  if (!poll.isAdmin) return null;
  const error = errorBox();
  const now = { diners: poll.diners, votersExpected: poll.votersExpected, eventDate: poll.eventDate, closesAt: poll.closesAt ? localMinute(new Date(poll.closesAt)) : '' };
  const f = {
    diners: h('input', { type: 'number', min: 1, max: 200, value: now.diners, required: true, inputMode: 'numeric' }),
    eventDate: h('input', { type: 'date', value: now.eventDate, required: true }),
  };
  if (poll.status === 'open') Object.assign(f, {
    votersExpected: h('input', { type: 'number', min: 1, max: 100, value: now.votersExpected, required: true, inputMode: 'numeric' }),
    closesAt: h('input', { type: 'datetime-local', value: now.closesAt }),
  });
  const b = h('button', { class: 'primary' }, 'Salvar mudanças');
  return h('details', { class: 'card' }, h('summary', {}, 'Mudar pessoas e datas'),
    h('form', { class: 'stack', onsubmit: (e) => {
      e.preventDefault();
      busy(b, error, async () => {
        const body = Object.fromEntries(Object.entries(f).filter(([k, el]) => el.value !== String(now[k])).map(([k, el]) => [k, el.value]));
        if (!Object.keys(body).length) throw new Error('Nada mudou.');
        for (const k of ['diners', 'votersExpected']) if (k in body) body[k] = Number(body[k]);
        if ('closesAt' in body) {
          if (body.closesAt.slice(0, 10) > f.eventDate.value) throw new Error('A votação precisa encerrar até o dia da ceia.');
          body.closesAt = body.closesAt ? new Date(body.closesAt).toISOString() : null;
        }
        await api('PATCH', `/polls/${poll.code}`, { code: poll.code, body });
        await render(); toast('Mudanças salvas.');
      });
    } },
    field('Quantos vão comer?', f.diners), f.votersExpected && field('Quantos vão votar?', f.votersExpected),
    field('Dia da ceia', f.eventDate), f.closesAt && field('Votação encerra em', f.closesAt, '(vazio: só quando você encerrar)'), error, b));
}

function addDish(poll) {
  const error = errorBox();
  const name = h('input', { maxLength: 80, required: true });
  const part = h('select', {}, PARTS.map(([p, l]) => h('option', { value: p }, l)));
  const b = h('button', {}, 'Incluir prato');
  return h('details', { class: 'card' }, h('summary', {}, 'Incluir um prato esquecido'),
    h('form', { class: 'stack', onsubmit: (e) => {
      e.preventDefault();
      busy(b, error, async () => {
        await api('POST', `/polls/${poll.code}/dishes`, { code: poll.code, body: { part: part.value, name: name.value } });
        await render(); toast('Prato incluído. Avise quem já votou para rever o voto.');
      });
    } }, field('Parte', part), field('Nome do prato', name), error, b));
}

function tabs(poll, current) {
  return h('nav', { class: 'tabs', 'aria-label': 'Seções da ceia' }, [['acompanhar', 'Resultado'], ['receitas', 'Receitas'], ['compras', 'Compras'], ['preparo', 'Preparo']]
    .map(([path, label]) => h('a', { href: `/v/${poll.code}/${path}`, 'aria-current': path === current && 'page' }, label)));
}

function tieNotice(poll) {
  const ties = poll.menuDecided ? [] : PARTS.filter(([p]) => poll.results[p].tied.length);
  return ties.length > 0 && h('p', { class: 'notice' }, `Empate em ${ties.map(([, l]) => l).join(', ')}: esses pratos ainda não estão no cardápio. ${poll.isAdmin ? 'Escolha quem entra em "Fechar o cardápio", no fim da aba Resultado.' : 'Quem organiza a ceia vai decidir.'}`);
}

function result(poll) {
  const menu = new Set(poll.menu);
  const total = poll.voters.length;
  show('Resultado', tabs(poll, 'acompanhar'), h('h1', {}, total ? 'O cardápio da ceia' : 'Ninguém votou'),
    h('p', { class: 'muted' }, `${poll.title}, ${day(poll.eventDate)}. ${people(total)} ${total === 1 ? 'votou' : 'votaram'}.`),
    tieNotice(poll),
    PARTS.filter(([p]) => poll.results[p].dishes.length).map(([p, label]) => {
      const r = poll.results[p];
      return [h('h2', {}, label), h('ul', { class: 'list' }, r.dishes.map((d) => h('li', { class: menu.has(d.id) ? 'win' : '' },
        h('div', { class: 'bar-head' }, h('h3', {}, d.name, menu.has(d.id) && h('span', { class: 'tag' }, 'na ceia'), !poll.menuDecided && r.tied.includes(d.id) && h('span', { class: 'tag tie' }, 'empate')), h('b', {}, `${d.votes} ${d.votes === 1 ? 'voto' : 'votos'}`)),
        bar(d.votes, total, `${d.name}: ${d.votes} de ${total} votos`),
        d.cannotEat.length > 0 && h('p', { class: 'warn' }, `Não pode comer: ${d.cannotEat.join(', ')}`))))];
    }),
    poll.isAdmin && menuForm(poll));
}

function menuForm(poll) {
  const { code } = poll;
  const forget = () => update((d) => { delete d.menus?.[code]; });
  // Vale só enquanto o cardápio salvo for o mesmo: outro aparelho pode ter fechado outro.
  const base = [...poll.menu].sort().join();
  const draft = device().menus?.[code];
  const chosen = new Set(draft?.base === base ? draft.ids : poll.menu);
  const mark = (id, on) => {
    chosen[on ? 'add' : 'delete'](id);
    update((d) => { d.menus = { ...d.menus, [code]: { base, ids: [...chosen] } }; });
  };
  const save = h('button', {
    class: 'primary wide', onclick: async () => {
      const short = PARTS.filter(([p]) => poll.results[p].tied.length && poll.results[p].dishes.filter((d) => chosen.has(d.id)).length < poll.seats[p]);
      if (short.length && !confirm(`Ainda falta desempatar: ${short.map(([, l]) => l).join(', ')}. Fechar o cardápio assim mesmo?`)) return;
      await act(save, poll, 'PUT', '/menu', { dishes: [...chosen] }, 'Cardápio fechado.', forget);
    },
  }, 'Salvar cardápio');
  const reopen = h('button', { class: 'wide', onclick: () => confirm('Reabrir a votação? O placar volta a ficar escondido, e ela só encerra quando você encerrar.') && act(reopen, poll, 'POST', '/reopen', { closesAt: null }, null, forget) }, 'Reabrir votação');
  return [h('h2', {}, 'Fechar o cardápio'), h('p', {}, 'Os mais votados já estão marcados. Desempate ou troque o que precisar.'),
    PARTS.filter(([p]) => poll.results[p].dishes.length).map(([p, label]) => h('fieldset', { class: 'part' }, h('legend', {}, label), h('p', { class: 'small muted' }, `Previsto: ${poll.seats[p]}`),
      poll.results[p].dishes.map((d) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: chosen.has(d.id), onchange: (e) => mark(d.id, e.target.checked) }), h('span', {}, d.name), h('b', {}, String(d.votes)))))),
    h('div', { class: 'stack' }, h('br'), save, reopen, settings(poll), adminLinkBlock(poll))];
}

// ---------- receitas ----------
// O que foi digitado e ainda não foi salvo fica no aparelho, só com os campos alterados.
const photosToSend = new Map();
function dishEditor(poll, d, withRecipe) {
  const error = errorBox();
  const draft = device().recipes[d.id] ?? {};
  const value = (k) => draft[k] ?? d[k] ?? '';
  const f = {
    name: h('input', { value: value('name'), maxLength: 80, required: true }),
    description: h('input', { value: value('description'), maxLength: 200 }),
  };
  if (withRecipe) Object.assign(f, {
    servings: h('input', { type: 'number', min: 1, max: 200, value: value('servings'), inputMode: 'numeric' }),
    ingredients: h('textarea', { value: value('ingredients'), maxLength: 5000, placeholder: '500 g de bacalhau\n2 colheres (sopa) de azeite\nsal a gosto' }),
    steps: h('textarea', { value: value('steps'), maxLength: 10000 }),
    prepDays: h('select', {}, [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: String(n) === String(value('prepDays')) }, n === 0 ? 'No dia da ceia' : n === 1 ? '1 dia antes' : `${n} dias antes`))),
    prepNote: h('input', { value: value('prepNote'), maxLength: 200, placeholder: 'Ex.: dessalgar o bacalhau' }),
  });
  const changes = () => Object.fromEntries(Object.entries(f).filter(([k, el]) => el.value !== String(d[k] ?? '')).map(([k, el]) => [k, el.value]));
  const keep = () => update((x) => {
    const now = changes();
    if (Object.keys(now).length) x.recipes[d.id] = now; else delete x.recipes[d.id];
  });
  const file = h('input', { type: 'file', accept: 'image/*', onchange: () => { if (file.files[0]) photosToSend.set(d.id, file.files[0]); else photosToSend.delete(d.id); } });
  const waiting = photosToSend.get(d.id);
  const b = h('button', { class: withRecipe ? 'primary wide' : 'primary' }, 'Salvar');
  const open = Object.keys(draft).length > 0 || !!waiting;
  // Na receita, texto e formulário trocam de lugar: volta ao começo do cartão e leva o foco junto.
  const settle = (target) => {
    target.focus({ preventScroll: true });
    const card = box.closest('article');
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView();
  };
  const summary = h('summary', withRecipe ? { onclick: () => requestAnimationFrame(() => settle(box.querySelector('form'))) } : {},
    withRecipe ? [h('span', {}, 'editar'), h('span', { class: 'sr' }, ` ${d.name}`)] : d.name);
  const box = h('details', { class: withRecipe ? 'edit' : 'card', open }, summary,
    h('form', { class: 'stack', tabIndex: -1, oninput: keep, onchange: keep, onsubmit: (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      form.inert = true; // o que fosse digitado durante o envio se perderia
      busy(b, error, async () => {
        const body = changes();
        for (const k of ['servings', 'prepDays']) if (k in body) body[k] = body[k] === '' ? null : Number(body[k]);
        if (withRecipe && f.ingredients.value.trim() && !f.servings.value) throw new Error('Diga quantas porções a receita rende, para ajustar as compras.');
        const picked = photosToSend.get(d.id);
        if (!Object.keys(body).length && !picked) throw new Error('Nada mudou neste prato.');
        if (Object.keys(body).length) await api('PATCH', `/polls/${poll.code}/dishes/${d.id}`, { code: poll.code, body });
        update((x) => { delete x.recipes[d.id]; });
        if (picked) await api('PUT', `/polls/${poll.code}/dishes/${d.id}/photo`, { code: poll.code, raw: await shrink(picked) });
        photosToSend.delete(d.id);
        await render(); toast(`${f.name.value}: salvo.`);
      }).finally(() => { form.inert = false; });
    } },
    field('Nome', f.name), field('Uma frase sobre ele', f.description, '(opcional)'),
    withRecipe && [
      field('A receita rende quantas porções?', f.servings, `(ajustamos para ${people(poll.diners)})`),
      field('Ingredientes', f.ingredients, '(um por linha, pode colar)'), field('Modo de preparo', f.steps),
      field('Começar quando?', f.prepDays), field('O que fazer antes do dia', f.prepNote, '(opcional)'),
    ],
    field('Foto', file, waiting ? `(escolhida: ${waiting.name})` : '(opcional)'), error,
    withRecipe ? h('div', { class: 'stack' }, b, h('button', { class: 'wide', type: 'button', onclick: () => { box.open = false; settle(summary); } }, 'Fechar edição')) : b));
  return box;
}

function recipes(poll) {
  const menu = poll.menu.map((id) => poll.dishes.find((d) => d.id === id));
  const missing = menu.filter((d) => !d.ingredients).length;
  show('Receitas', tabs(poll, 'receitas'), h('h1', {}, 'Receitas'), tieNotice(poll),
    !menu.length && h('p', {}, 'O cardápio ainda não tem pratos. Feche o cardápio na aba Resultado.'),
    poll.isAdmin && missing > 0 && h('p', { class: 'notice' }, `${missing === 1 ? 'Falta 1 receita' : `Faltam ${missing} receitas`}. A lista de compras só soma o que estiver aqui.`),
    PARTS.map(([p, label]) => {
      const own = menu.filter((d) => d.part === p);
      return own.length > 0 && [h('h2', {}, label), h('div', { class: 'stack' }, own.map((d) => h('article', { class: 'card stack recipe' },
        h('div', { class: 'row' }, photo(d), h('h3', {}, d.name)),
        h('div', { class: 'stack read' },
          d.description && h('p', { class: 'muted' }, d.description),
          d.ingredients ? [h('p', { class: 'label' }, `Ingredientes${d.servings ? ` (rende ${d.servings} porções)` : ''}`), h('p', { class: 'pre' }, d.ingredients)] : h('p', { class: 'muted' }, 'Receita ainda não escrita.'),
          d.steps && [h('p', { class: 'label' }, 'Modo de preparo'), h('p', { class: 'pre' }, d.steps)]),
        poll.isAdmin && dishEditor(poll, d, true))))];
    }));
}

function shopping(poll) {
  // Guarda a quantidade junto: se ela mudar, o item volta para a lista.
  const bought = { ...device().bought[poll.code] };
  const got = (i) => bought[i.key] === i.amount;
  const missing = poll.menu.filter((id) => !poll.dishes.find((x) => x.id === id).ingredients).map((id) => poll.dishes.find((x) => x.id === id).name);
  const tally = h('b');
  const progress = bar(0, poll.shopping.length, 'Itens comprados');
  const count = () => {
    const n = poll.shopping.filter(got).length;
    progress.value = n; tally.textContent = `${n} de ${poll.shopping.length}`;
  };
  count();
  const text = () => `Compras da ${poll.title}\n${poll.shopping.map((i) => `- ${i.item}${i.amount && `: ${i.amount}`}${i.note && ` (${i.note})`}`).join('\n')}`;
  show('Lista de compras', tabs(poll, 'compras'), h('h1', {}, 'Lista de compras'), h('p', { class: 'muted' }, `Quantidades para ${people(poll.diners)}.`), settings(poll), h('br'), tieNotice(poll),
    missing.length > 0 && h('p', { class: 'notice' }, `Ainda sem receita, fora da lista: ${missing.join(', ')}.`),
    poll.shopping.length ? [
      h('div', { class: 'big' }, h('div', { class: 'bar-head' }, h('h3', {}, 'No carrinho'), tally), progress),
      h('div', {}, poll.shopping.map((i) => h('label', { class: 'check buy' }, h('input', {
        type: 'checkbox', checked: got(i), onchange: (e) => {
          if (e.target.checked) bought[i.key] = i.amount; else delete bought[i.key];
          update((d) => { d.bought[poll.code] = bought; }); count();
        },
      }), h('span', {}, i.item, h('small', {}, i.dishes.join(', ')), i.note && h('small', { class: 'warn' }, i.note)), h('b', {}, i.amount)))),
      h('p', { class: 'small muted' }, h('br'), 'As marcações ficam só neste aparelho.'),
      h('a', { class: 'btn wide', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(text())}` }, 'Mandar lista no WhatsApp'),
    ] : h('p', {}, 'A lista aparece quando as receitas do cardápio forem escritas.'));
}

function prep(poll) {
  show('Preparo', tabs(poll, 'preparo'), h('h1', {}, 'O que fazer em cada dia'), tieNotice(poll),
    poll.schedule.length ? poll.schedule.map((s) => [h('h2', {}, day(s.date)), s.date < localDate(new Date()) && h('p', { class: 'warn' }, 'Esse dia já passou. Veja se dá para adiantar ou troque o prato.'), h('ul', { class: 'list' }, s.tasks.map((t) => h('li', { class: 'card' }, t.dish && h('h3', {}, t.dish), t.text)))])
      : h('p', {}, 'O cronograma aparece quando o cardápio tiver pratos.'));
}

// ---------- rotas ----------
const SCREENS = { '': voteScreen, convite: invite, acompanhar: track, receitas: recipes, compras: shopping, preparo: prep };
let turn = 0;
async function render() {
  stopRefresh();
  const mine = ++turn;
  const [, v, rawCode, screen = ''] = location.pathname.split('/');
  if (location.pathname === '/') return home();
  if (location.pathname === '/criar') return createScreen();
  const code = rawCode?.toUpperCase();
  // Entre as partes do voto não precisa de internet.
  if (v === 'v' && screen === '' && voting?.code === code && location.search) return voting.step();
  voting = null;
  if (v !== 'v' || !code || !SCREENS[screen]) return show('Não encontrada', h('h1', {}, 'Essa página não existe'), h('a', { class: 'btn', href: '/' }, 'Ir para o início'));

  try {
    const path = `/polls/${encodeURIComponent(code)}`;
    const org = location.hash.match(/^#org=([\w-]*)$/);
    let poll = await api('GET', path, { code, ...(org && { admin: org[1] }) });
    if (mine !== turn) return;
    if (org) {
      history.replaceState(history.state, '', location.pathname); // não deixa o segredo na barra de endereço
      // Só guarda o segredo depois de conferir: link cortado não pode apagar o certo.
      if (poll.isAdmin) remember(code, { admin: org[1] });
      else {
        toast('Esse link de organizador não vale. Confira se ele foi copiado inteiro.');
        poll = await api('GET', path, { code });
        if (mine !== turn) return;
      }
    }
    if (device().polls[code]) remember(code, { title: poll.title });
    if (poll.status === 'open' && ['receitas', 'compras', 'preparo'].includes(screen)) return go(`/v/${code}/acompanhar`, true);
    SCREENS[screen](poll);
    if (screen === 'acompanhar' && poll.status === 'open') watch(poll, mine);
  } catch (e) {
    if (mine !== turn) return;
    show('Erro', h('h1', {}, e.status === 404 ? 'Votação não encontrada' : 'Não deu para carregar'), h('p', {}, e.message),
      h('div', { class: 'row' }, h('button', { onclick: () => render() }, 'Tentar de novo'), h('a', { class: 'btn', href: '/' }, 'Ir para o início')));
  }
}

// Atualiza a participação sem atropelar quem está com um formulário aberto.
function watch(poll, mine) {
  const snapshot = (p) => JSON.stringify([p.status, p.voters, p.dishes]);
  const timer = setInterval(async () => {
    if (document.hidden || root.querySelector('details[open]')) return;
    const fresh = await api('GET', `/polls/${poll.code}`, { code: poll.code }).catch(() => null);
    if (!fresh || mine !== turn || root.querySelector('details[open]') || snapshot(fresh) === snapshot(poll)) return;
    poll = fresh;
    if (poll.status === 'closed') clearInterval(timer);
    track(poll);
  }, 8000);
  stopRefresh = () => clearInterval(timer);
}

render();
