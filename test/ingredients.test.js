import { describe, expect, it } from 'vitest';
import { parseIngredient, shoppingList } from '../src/ingredients.js';

const p = (line) => {
  const { qty, unit, item } = parseIngredient(line);
  return [qty, unit, item];
};
const list = (people, ...recipes) =>
  shoppingList(recipes.map(([servings, ingredients], i) => ({ name: `Prato ${i + 1}`, servings, ingredients })), people)
    .map((x) => [x.item, x.amount]);

describe('parseIngredient', () => {
  it.each([
    ['500 g de bacalhau', [500, 'g', 'bacalhau']],
    ['500g bacalhau', [500, 'g', 'bacalhau']],
    ['1,5 kg de batata', [1500, 'g', 'batata']],
    ['1.5 kg de batata', [1500, 'g', 'batata']],
    ['1.000 g de farinha', [1000, 'g', 'farinha']],
    ['1/2 litro de leite', [500, 'ml', 'leite']],
    ['1 1/2 xícara de arroz', [1.5, 'xícara', 'arroz']],
    ['1½ xícaras de arroz', [1.5, 'xícara', 'arroz']],
    ['½ xícara de azeite', [0.5, 'xícara', 'azeite']],
    ['2 colheres (sopa) de azeite', [2, 'colher de sopa', 'azeite']],
    ['2 colheres de sopa de azeite', [2, 'colher de sopa', 'azeite']],
    ['1 colher de chá de sal', [1, 'colher de chá', 'sal']],
    ['2 a 3 dentes de alho', [3, 'dente', 'alho']],
    ['2-3 dentes de alho', [3, 'dente', 'alho']],
    ['3 ovos', [3, null, 'ovos']],
    ['- 3 ovos', [3, null, 'ovos']],
    ['• 3 ovos', [3, null, 'ovos']],
    ['sal a gosto', [null, null, 'sal a gosto']],
    ['1 lata de leite condensado (395 g)', [1, 'lata', 'leite condensado (395 g)']],
    ['1 lata (395 g) de leite condensado', [1, 'lata', 'leite condensado (395 g)']],
    // "e meia", frações e barras de vários jeitos
    ['1 e 1/2 xícara de arroz', [1.5, 'xícara', 'arroz']],
    ['2 e 1/2 kg de pernil', [2500, 'g', 'pernil']],
    ['1 e ½ xícara de arroz', [1.5, 'xícara', 'arroz']],
    ['1⁄2 xícara de arroz', [0.5, 'xícara', 'arroz']],
    ['2 e meia xícaras de arroz', [2.5, 'xícara', 'arroz']],
    ['1 litro e meio de leite', [1500, 'ml', 'leite']],
    ['1 kg e meio de carne moída', [1500, 'g', 'carne moída']],
    ['1 xícara e meia de açúcar', [1.5, 'xícara', 'açúcar']],
    ['1 xícara e 1/2 de açúcar', [1.5, 'xícara', 'açúcar']],
    ['quilo e meio de carne', [1500, 'g', 'carne']],
    ['1 kg e 200 g de lombo', [1200, 'g', 'lombo']],
    // números por extenso
    ['meia xícara de azeite', [0.5, 'xícara', 'azeite']],
    ['meio quilo de camarão', [500, 'g', 'camarão']],
    ['uma lata de milho', [1, 'lata', 'milho']],
    ['duas cebolas', [2, null, 'cebolas']],
    ['uma dúzia de ovos', [12, null, 'ovos']],
    ['meia dúzia de ovos', [6, null, 'ovos']],
    ['2 unidades de limão', [2, null, 'limão']],
    // faixas: compra-se o maior
    ['500 g a 1 kg de camarão', [1000, 'g', 'camarão']],
    ['de 2 a 3 kg de pernil', [3000, 'g', 'pernil']],
    ['cerca de 2 kg de pernil', [2000, 'g', 'pernil']],
    ['2 x 395 g de leite condensado', [790, 'g', 'leite condensado']],
    // medidas de site de receita
    ['1 xícara (chá) de açúcar', [1, 'xícara', 'açúcar']],
    ['1 xícara (de chá) de açúcar', [1, 'xícara', 'açúcar']],
    ['1 xícara de chá de leite', [1, 'xícara', 'leite']],
    ['1 colher (sopa) cheia de manteiga', [1, 'colher de sopa', 'manteiga']],
    ['2 colheres de sopa rasas de sal', [2, 'colher de sopa', 'sal']],
    ['1. 500 g de bacalhau', [500, 'g', 'bacalhau']],
    ['2) 3 ovos', [3, null, 'ovos']],
    // quantidade no fim
    ['Bacalhau 1 kg', [1000, 'g', 'Bacalhau']],
    ['Cebola: 2', [2, null, 'Cebola']],
    ['Arroz - 2 xícaras', [2, 'xícara', 'Arroz']],
    ['Leite 1 litro e meio', [1500, 'ml', 'Leite']],
    ['Coca-Cola 2 litros', [2000, 'ml', 'Coca-Cola']],
    // melhor não entender do que entender errado
    ['Farinha tipo 1', [null, null, 'Farinha tipo 1']],
    ['suco de 2 limões', [null, null, 'suco de 2 limões']],
    ['um pouco de sal', [null, null, 'um pouco de sal']],
    ['500 g/pacote de massa', [null, null, '500 g/pacote de massa']],
    ['Refrigerante: 3 garrafas de 2L', [null, null, 'Refrigerante: 3 garrafas de 2L']],
    ['2 cebolas e 1 tomate', [null, null, '2 cebolas e 1 tomate']],
    ['100 g de manteiga + 2 ovos', [null, null, '100 g de manteiga + 2 ovos']],
    ['🍗 1 peru', [1, null, 'peru']],
    ['✅ 2 cebolas', [2, null, 'cebolas']],
    ['1️⃣ 2 cebolas', [2, null, 'cebolas']],
    ['1 litro(s) de água', [1000, 'ml', 'água']],
    ['2 xíc. de açúcar', [2, 'xícara', 'açúcar']],
    ['1 peru de 5 kg', [1, null, 'peru de 5 kg']],
    ['1/4 de xícara de azeite', [0.25, 'xícara', 'azeite']],
    ['1 1/4 de xícara de leite', [1.25, 'xícara', 'leite']],
    ['1.500 kg de bacalhau', [1500, 'g', 'bacalhau']],
    ['0.500 kg de camarão', [500, 'g', 'camarão']],
    ['0.500 g de açafrão', [0.5, 'g', 'açafrão']],
    ['1.200 L de leite', [1200, 'ml', 'leite']],
    ['1.200 ml de leite', [1200, 'ml', 'leite']],
    ['Leite (1 litro)', [1000, 'ml', 'Leite']],
    ['1 kg 200 g de pernil', [1200, 'g', 'pernil']],
    ['1.½ kg de uva', [1500, 'g', 'uva']],
    ['cem gramas de queijo', [100, 'g', 'queijo']],
    ['duzentos e cinquenta gramas de queijo', [250, 'g', 'queijo']],
    ['1 xícara mais 2 colheres de açúcar', [null, null, '1 xícara mais 2 colheres de açúcar']],
    ['2 ovos e uma gema', [null, null, '2 ovos e uma gema']],
    ['1 cenoura, 1 cebola', [null, null, '1 cenoura, 1 cebola']],
    ['1 cebola grande, picada', [1, null, 'cebola grande, picada']],
    ['1-1/2 xícara de leite', [1.5, 'xícara', 'leite']],
    ['11/2 kg de bacalhau', [null, null, '11/2 kg de bacalhau']],
    ['1 cenoura,1 cebola', [null, null, '1 cenoura,1 cebola']],
    ['1 cenoura; 1 cebola', [null, null, '1 cenoura; 1 cebola']],
    ['1 cebola / 2 tomates', [null, null, '1 cebola / 2 tomates']],
    ['1-½ xícara de leite', [1.5, 'xícara', 'leite']],
    ['1–1/2 xícara de leite', [1.5, 'xícara', 'leite']],
    ['umbigo de boi', [null, null, 'umbigo de boi']],
  ])('%s', (line, expected) => expect(p(line)).toEqual(expected));

  it('não confunde o começo de uma palavra com unidade', () => {
    expect(p('3 gemas')).toEqual([3, null, 'gemas']);
    expect(p('2 limões')).toEqual([2, null, 'limões']);
    expect(p('2 laranjas')).toEqual([2, null, 'laranjas']);
  });
  it('não inventa quantidade em fração impossível', () => {
    expect(p('1/0 kg de sal')).toEqual([null, null, '1/0 kg de sal']);
  });
  it('mantém a linha quando só há número e unidade', () => {
    expect(p('500 g')).toEqual([null, null, '500 g']);
  });
});

describe('shoppingList', () => {
  it('soma o mesmo item entre receitas, com kg e g juntos', () => {
    expect(list(4, [4, '1 kg de batata'], [4, '500 g de Batatas'])).toEqual([['batata', '1,5 kg']]);
  });
  it('junta singular, plural e acentos', () => {
    expect(list(4, [4, '1 limão'], [4, '2 limões'])).toEqual([['limão', '3']]);
    expect(list(4, [4, '1 pão'], [4, '2 pães'])).toEqual([['pão', '3']]);
  });
  it('ajusta ao número de pessoas e arredonda para cima o que não se compra pela metade', () => {
    expect(list(10, [4, '1 kg de peru\n3 ovos\n1 lata de milho'])).toEqual([
      ['milho', '3 latas'], ['ovos', '8'], ['peru', '2,5 kg'],
    ]);
  });
  it('arredonda só depois de somar', () => {
    expect(list(2, [4, '1 cebola'], [4, '1 cebola'])).toEqual([['cebola', '1']]);
  });
  it('não deixa erro de ponto flutuante comprar um a mais', () => {
    expect(list(6, [10, '5 ovos'])).toEqual([['ovos', '3']]);
    expect(list(3, [10, '10 ovos'])).toEqual([['ovos', '3']]);
  });
  it('mostra unidades incompatíveis lado a lado em vez de converter', () => {
    expect(list(4, [4, '200 g de farinha'], [4, '1 xícara de farinha'])).toEqual([['farinha', '200 g + 1 xícara']]);
  });
  it('deixa claro o que é unidade quando soma com peso', () => {
    expect(list(4, [4, '4 batatas'], [4, '1 kg de batata'])).toEqual([['batatas', '4 un. + 1 kg']]);
  });
  it('nunca some com linha sem quantidade e não a repete', () => {
    expect(list(4, [4, 'sal a gosto'], [4, 'Sal a gosto'])).toEqual([['sal a gosto', '']]);
  });
  it('avisa quando uma linha não foi ajustada, e quantas vezes aparece', () => {
    const notes = (people, ...lines) => shoppingList(lines.map((ingredients, i) => ({ name: `P${i}`, servings: 4, ingredients })), people).map((x) => x.note);
    expect(notes(8, 'suco de 2 limões')).toEqual(['não ajustado']);
    expect(notes(4, 'suco de 2 limões', 'suco de 2 limões')).toEqual(['não ajustado, aparece 2 vezes']);
    expect(notes(4, 'suco de 2 limões')).toEqual(['']);
    expect(notes(8, 'sal a gosto', 'sal a gosto')).toEqual(['']);
  });
  it('não esconde número que não soube ler dentro de outro item', () => {
    const out = shoppingList([{ name: 'A', servings: 4, ingredients: '500 ml de leite' }, { name: 'B', servings: 4, ingredients: 'leite (umas 2 canecas)' }], 4);
    expect(out.map((x) => x.item)).toEqual(['leite', 'leite (umas 2 canecas)']);
  });
  it('não esconde que outra receita usa o item sem dizer quanto', () => {
    expect(list(4, [4, '2 cebolas'], [4, 'cebola'])).toEqual([['cebolas', '2 + a gosto']]);
  });
  it('junta a mesma lata com e sem o peso entre parênteses, mas não tipos diferentes', () => {
    expect(list(4, [4, '1 lata de milho (200 g)'], [4, '1 lata de milho'])).toEqual([['milho (200 g)', '2 latas']]);
    expect(list(4, [4, '1 pacote de farinha (500 g)'], [4, '1 pacote de farinha (1 kg)'], [4, '1 pacote de farinha (500 g)']))
      .toEqual([['farinha (1 kg)', '1 pacote'], ['farinha (500 g)', '2 pacotes']]);
    expect(list(4, [4, '100 g de queijo (minas)'], [4, '100 g de queijo (prato)'])).toHaveLength(2);
  });
  it('ignora linhas vazias e títulos como "Para o molho:"', () => {
    expect(list(4, [4, 'Para o molho:\n\n1 cebola'])).toEqual([['cebola', '1']]);
  });
  it('diz de quais pratos vem cada item', () => {
    const out = shoppingList([
      { name: 'Salpicão', servings: 4, ingredients: '1 cebola\n2 cebolas' },
      { name: 'Farofa', servings: 4, ingredients: '1 cebola' },
    ], 4);
    expect(out[0].dishes).toEqual(['Salpicão', 'Farofa']);
  });
  it('aceita prato sem receita', () => expect(list(4, [4, ''], [4, null])).toEqual([]));
});
