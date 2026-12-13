// Lê "500 g de bacalhau" e soma ingredientes entre receitas.
// Regra de ouro: o que não for entendido aparece na lista como foi escrito.

const FRACTIONS = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8' };

// [formas aceitas, unidade, fator, plural]
const UNITS = [
  [['kg', 'kgs', 'quilo', 'quilos', 'kilo', 'kilos'], 'g', 1000],
  [['g', 'gr', 'grs', 'grama', 'gramas'], 'g', 1],
  [['l', 'lt', 'litro', 'litros'], 'ml', 1000],
  [['ml'], 'ml', 1],
  [['xicara', 'xicaras', 'xic', 'xics'], 'xícara', 1, 'xícaras'],
  [['unidade', 'unidades', 'und', 'un', 'unid'], null, 1],
  [['duzia', 'duzias'], null, 12],
  [['copo', 'copos'], 'copo', 1, 'copos'],
  [['dente', 'dentes'], 'dente', 1, 'dentes'],
  [['lata', 'latas'], 'lata', 1, 'latas'],
  [['caixa', 'caixas'], 'caixa', 1, 'caixas'],
  [['caixinha', 'caixinhas'], 'caixinha', 1, 'caixinhas'],
  [['pacote', 'pacotes', 'pct'], 'pacote', 1, 'pacotes'],
  [['garrafa', 'garrafas'], 'garrafa', 1, 'garrafas'],
  [['vidro', 'vidros'], 'vidro', 1, 'vidros'],
  [['pote', 'potes'], 'pote', 1, 'potes'],
  [['maco', 'macos'], 'maço', 1, 'maços'],
  [['ramo', 'ramos'], 'ramo', 1, 'ramos'],
  [['folha', 'folhas'], 'folha', 1, 'folhas'],
  [['fatia', 'fatias'], 'fatia', 1, 'fatias'],
  [['pitada', 'pitadas'], 'pitada', 1, 'pitadas'],
  [['punhado', 'punhados'], 'punhado', 1, 'punhados'],
  [['fio', 'fios'], 'fio', 1, 'fios'],
  [['cabeca', 'cabecas'], 'cabeça', 1, 'cabeças'],
  [['cubo', 'cubos'], 'cubo', 1, 'cubos'],
  [['tablete', 'tabletes'], 'tablete', 1, 'tabletes'],
  [['barra', 'barras'], 'barra', 1, 'barras'],
  [['envelope', 'envelopes'], 'envelope', 1, 'envelopes'],
  [['sache', 'saches'], 'sachê', 1, 'sachês'],
  [['saco', 'sacos'], 'saco', 1, 'sacos'],
  [['bandeja', 'bandejas'], 'bandeja', 1, 'bandejas'],
  [['posta', 'postas'], 'posta', 1, 'postas'],
  [['taca', 'tacas'], 'taça', 1, 'taças'],
];
const PLURAL = new Map(UNITS.filter((u) => u[3]).map((u) => [u[1], u[3]]));
const FRACTIONAL = new Set(['xícara', 'copo', 'colher', 'colher de sopa', 'colher de chá', 'colher de sobremesa', 'colher de café']);

const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const WORDS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cem: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, meio: 0.5, meia: 0.5 };
const FRAC = String.raw`\d+\s*/\s*\d+`;
const DEC = String.raw`\d+(?:[.,]\d+)*`;
const WORD = `(?:${Object.keys(WORDS).join('|').replace('tres', 'tr[eê]s')})(?![\\p{L}\\p{N}])`;
const HALF = String.raw`mei[oa](?![\p{L}\p{N}])`;
// "1 e 1/2", "1 1/2", "1 e meia", "1/2", "1,5", "duas"
const AMOUNT = new RegExp(`^(?:(${DEC}|${WORD})(?:\\s+e\\s+|\\s+|[-–])(${FRAC})|(${DEC}|${WORD})\\s+e\\s+(${HALF})|(${FRAC}|${DEC}|${WORD}))`, 'iu');

function number(text) {
  const word = WORDS[plain(text)];
  if (word) return word;
  const frac = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  // "11/2" é quase sempre "1 1/2" que perdeu o espaço: melhor não adivinhar.
  if (frac) return frac[1].length > 1 && Number(frac[1]) > Number(frac[2]) ? NaN : Number(frac[1]) / Number(frac[2]);
  // "1.000" é mil; "1.5" e "1,5" são um e meio.
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replaceAll('.', '');
  return Number(text.replace(',', '.'));
}

function readAmount(text) {
  const m = text.match(AMOUNT);
  if (!m) return null;
  const qty = [m[1] ?? m[3] ?? m[5], m[2] ?? m[4]].filter(Boolean).map(number).reduce((x, y) => x + y);
  return Number.isFinite(qty) && qty > 0 ? { qty, text: m[0], rest: text.slice(m[0].length) } : null;
}

function readUnit(text) {
  const t = text.trimStart();
  const of = t.match(/^de\s+/i); // "1/4 de xícara"
  if (of) return readUnit(t.slice(of[0].length));
  const spoon = t.match(/^(?:colher(?:es)?|col\.?|c\.)(?:\s*\(?\s*(?:de\s+)?(sopa|ch[áa]|sobremesa|caf[ée])(?![\p{L}])\s*\)?)?(?=[\s,]|$)/iu);
  if (spoon && (spoon[1] || /^colher/i.test(spoon[0]))) {
    const kind = spoon[1] && { sopa: 'sopa', cha: 'chá', sobremesa: 'sobremesa', cafe: 'café' }[plain(spoon[1])];
    return { unit: kind ? `colher de ${kind}` : 'colher', factor: 1, rest: t.slice(spoon[0].length) };
  }
  const word = t.match(/^(\p{L}+)\.?(?=[\s,]|$)/u);
  const found = word && UNITS.find((u) => u[0].includes(plain(word[1])));
  if (!found) return null;
  let rest = t.slice(word[0].length);
  // "xícara (chá)" e "xícara de chá de leite" são só xícara.
  if (found[1] === 'xícara') rest = rest.replace(/^\s*\(\s*(?:de\s+)?ch[áa]\s*\)|^\s+(?:de\s+)?ch[áa](?=\s+d[eoa]s?\s)/i, '');
  if (found[1] === 'copo') rest = rest.replace(/^\s*\(?\s*americanos?\s*\)?/i, '');
  return { unit: found[1], factor: found[2], rest };
}

// Lê uma medida no começo do texto: "1 kg e meio", "500 g a 1 kg", "2 x 395 g".
function readMeasure(text) {
  const n = readAmount(text);
  if (!n) return null;
  const u = readUnit(n.rest);
  // "1.500 g" é mil e quinhentos; "1.500 kg" é um quilo e meio.
  if (u?.factor === 1000 && /^\d{1,3}\.\d{3}$/.test(n.text)) n.qty = Number(n.text);
  let m = u ? { qty: n.qty * u.factor, unit: u.unit, rest: u.rest } : { qty: n.qty, unit: null, rest: n.rest };
  if (u) {
    const half = m.rest.match(new RegExp(`^\\s+e\\s+(${HALF}|${FRAC})`, 'iu'));
    if (half) {
      m = { ...m, qty: m.qty + number(half[1]) * u.factor, rest: m.rest.slice(half[0].length) };
      if (!Number.isFinite(m.qty)) return null;
    }
    m.rest = m.rest.replace(/^\s+(?:bem\s+)?(?:chei[oa]s?|ras[oa]s?)(?=\s|$)/i, '');
  }
  const joined = u && /^\s+\d/.test(m.rest) && readMeasure(m.rest.trimStart()); // "1 kg 200 g"
  if (joined && joined.unit === m.unit) return { ...joined, qty: m.qty + joined.qty };
  const link = m.rest.match(/^\s*(-|–|x|×|e|a|at[ée]|ou)\s*(?=[\d\p{L}])/iu);
  const next = link && (/^[\p{L}]/u.test(link[1]) && !/^x/i.test(link[1]) && !/\s$/.test(link[0]) ? null : readMeasure(m.rest.slice(link[0].length)));
  if (!next) return m;
  const op = plain(link[1]);
  if (op === 'x' || op === '×') return m.unit === null && next.unit ? { ...next, qty: m.qty * next.qty } : null;
  // "duzentos e cinquenta gramas"
  if (op === 'e' && !m.unit && /^\p{L}/u.test(n.text) && m.qty >= 20 && next.qty < (m.qty >= 100 ? 100 : 10)) return { ...next, qty: (m.qty + next.qty) };
  if (op === 'e') return m.unit && m.unit === next.unit ? { ...next, qty: m.qty + next.qty } : null;
  if (m.unit && m.unit !== next.unit) return null;
  return next; // faixa: compra-se o maior
}

const SECOND_ITEM = new RegExp(`(?:\\s(?:e|\\+|mais)|,)\\s+(?:\\d|${WORD})|[;/]\\s*\\d|\\p{L},\\d`, 'iu');
const NUMBER = new RegExp(`\\d|(?:^|\\s)(?!uma?\\s)${WORD}`, 'iu');

export function parseIngredient(line) {
  const raw = line.normalize('NFC').replace(/^\s*\d\uFE0F?\u20E3/, '').replace(/^[^\p{L}\p{N}(½⅓⅔¼¾⅛]+/u, '').trim().replace(/\s+/g, ' ');
  const unknown = { qty: null, unit: null, item: raw };
  const text = raw.replace(/[⁄∕]/g, '/').replace(/(\p{L})\((?:s|es)\)/giu, '$1')
    .replace(/(\d)\s*[.–-]\s*(?=[½⅓⅔¼¾⅛])/g, '$1')
    .replace(/\s*([½⅓⅔¼¾⅛])\s*/g, (_, f) => ` ${FRACTIONS[f]} `).trim()
    .replace(/^\d+(?:\)|\.(?=\s))\s*/, '') // "1. 500 g" e "2) 3 ovos": numeração da lista
    .replace(/^(?:cerca de|aproximadamente|mais ou menos|de)\s+(?=\d)/i, '')
    .replace(/^(?=(?:quilo|kilo|litro|x[íi]cara|d[úu]zia|copo|colher)\s+e\s+mei[oa]\s)/i, '1 ');

  const start = readMeasure(text);
  if (start) {
    let item = start.rest.trim().replace(/^(\([^)]*\))\s+(?:d[eoa]s?\s+)?(.+)$/i, '$2 $1').replace(/^d[eoa]s?\s+/i, '').trim();
    const leftover = /^(?:[^\p{L}\p{N}]|(?:e|a|x|ou|até|mais|pouco|poucos|pouca)\s|\p{L}+\/)/iu.test(item) || SECOND_ITEM.test(item);
    return item && !leftover ? { qty: start.qty, unit: start.unit, item } : unknown;
  }
  const paren = text.match(/^([^\d(]+)\(([^)]*)\)$/); // "Leite (1 litro)"
  const inside = paren && readMeasure(paren[2].trim());
  if (inside?.unit && !inside.rest.trim()) return { qty: inside.qty, unit: inside.unit, item: paren[1].trim() };
  // Quantidade no fim: "Bacalhau 1 kg", "Cebola: 2".
  for (const m of text.matchAll(/\s*([:–-]?)\s+(?=[\d\p{L}])/gu)) {
    const end = readMeasure(text.slice(m.index + m[0].length));
    if (end && !end.rest.trim() && (end.unit || m[1]) && m.index > 0 && !/\d/.test(text.slice(0, m.index))) return { qty: end.qty, unit: end.unit, item: text.slice(0, m.index) };
  }
  return unknown;
}

const singular = (w) =>
  w.length < 4 ? w
    : /(oes|aes|aos)$/.test(w) ? w.replace(/(oes|aes|aos)$/, 'ao')
      : /[zr]es$/.test(w) ? w.slice(0, -2)
        : /ais$/.test(w) ? w.replace(/ais$/, 'al')
          : /ns$/.test(w) ? w.replace(/ns$/, 'm')
            : /[^s]s$/.test(w) ? w.slice(0, -1) : w;

// O peso entre parênteses não separa "milho (200 g)" de "milho"; já "queijo (minas)" é outro item.
const SIZE = /\([^)]*\d[^)]*\)/g;
const keyOf = (item) => plain(item).replace(SIZE, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map(singular).join(' ');

const br = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
// A folga evita que 3,0000000001 ovos vire 4.
const ceil = (n, step = 1) => Math.ceil(n / step - 1e-6) * step;

function format(unit, qty) {
  if (unit === 'g' || unit === 'ml') {
    const n = ceil(qty);
    return n >= 1000 ? `${br(ceil(n, 10) / 1000)} ${unit === 'g' ? 'kg' : 'L'}` : `${n} ${unit}`;
  }
  const n = ceil(qty, FRACTIONAL.has(unit) ? 0.25 : 1);
  if (!unit) return br(n);
  return `${br(n)} ${n > 1 ? PLURAL.get(unit) ?? unit.replace('colher', 'colheres') : unit}`;
}

export function shoppingList(dishes, people) {
  const items = new Map();
  // Mesmo produto em tamanhos diferentes (pacote de 500 g e de 1 kg) não pode ser somado.
  const sizes = new Map();
  for (const dish of dishes) for (const line of (dish.ingredients ?? '').split('\n')) {
    const { qty, item } = parseIngredient(line);
    const size = qty !== null && plain(item).match(SIZE)?.join(' ').replace(/\s/g, '');
    if (size) sizes.set(keyOf(item), (sizes.get(keyOf(item)) ?? new Set()).add(size));
  }
  for (const dish of dishes) {
    const factor = people / (dish.servings || people);
    for (const line of (dish.ingredients ?? '').split('\n')) {
      if (!line.trim() || /^[^\d]*:\s*$/.test(line)) continue;
      const { qty, unit, item } = parseIngredient(line);
      // Linha com número que não foi lida fica separada e inteira, para ninguém perder a quantidade de vista.
      const base = (qty === null && NUMBER.test(item) ? plain(item) : keyOf(item)) || item;
      const size = sizes.get(base)?.size > 1 && qty !== null ? plain(item).match(SIZE)?.join(' ').replace(/\s/g, '') ?? '' : '';
      const key = base + size;
      const entry = items.get(key) ?? { key, item, totals: new Map(), dishes: [], loose: 0, unscaled: false };
      items.set(key, entry);
      if (qty !== null) entry.totals.set(unit, (entry.totals.get(unit) ?? 0) + qty * factor);
      else {
        entry.loose++;
        if (Math.abs(factor - 1) > 1e-9) entry.unscaled = true;
      }
      if (!entry.dishes.includes(dish.name)) entry.dishes.push(dish.name);
    }
  }
  return [...items.values()].map(({ key, item, totals, dishes: from, loose, unscaled }) => {
    const amounts = [...totals].map(([u, q]) => format(u, q) + (!u && totals.size > 1 ? ' un.' : ''));
    if (amounts.length && loose) amounts.push('a gosto');
    // Há um número na linha que não soubemos ler: quem compra precisa saber que ele não foi multiplicado.
    const hasNumber = !amounts.length && NUMBER.test(item);
    const note = hasNumber && (unscaled || loose > 1) ? `não ajustado${loose > 1 ? `, aparece ${loose} vezes` : ''}` : '';
    return { key, item, amount: amounts.join(' + '), note, dishes: from };
  }).sort((a, b) => a.item.localeCompare(b.item, 'pt-BR'));
}
