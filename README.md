# O que vai ter na ceia?

Site para a família votar nos pratos da ceia de Natal. No fim, saem o cardápio, as receitas, a lista de compras e o cronograma de preparo. O porquê das escolhas está em [docs/ideas/votacao-ceia.md](docs/ideas/votacao-ceia.md).

## Como funciona

1. Alguém cria a votação com os nomes dos pratos e manda o link (ou o código) para a família.
2. Cada pessoa vota em cinco telas: Entrada, Prato principal, Acompanhamentos, Sobremesa e Bebidas.
3. Enquanto a votação está aberta, a barra mostra só quantos já votaram.
4. Quando encerra (na hora marcada ou pelo organizador), aparecem as barras por prato e o cardápio. Empate na última vaga é decidido por quem organiza.
5. O organizador escreve as receitas dos vencedores, e o site monta a lista de compras e o cronograma.

Não há senha. Quem cria recebe um **link de organizador**: quem tiver esse link controla a votação, e não há como recuperá-lo se for perdido em todos os aparelhos.

## Rodar no computador

Precisa de Node 22.19 ou mais novo.

```bash
npm install
npm run dev
```

Abra http://localhost:8787. Os testes rodam com `npm test`, e os de navegador com `npm run test:e2e` (usam o Google Chrome instalado).

## Publicar na Cloudflare (gratuito)

Na primeira vez:

```bash
npx wrangler login
npx wrangler d1 create ceia --binding DB --update-config
```

O segundo comando grava o identificador do banco em `wrangler.jsonc`. O endereço do site também fica lá, em `routes`: o domínio precisa estar na mesma conta da Cloudflare. Daí em diante, inclusive na primeira publicação:

```bash
npm run deploy
```

Cópia de segurança do banco: `npx wrangler d1 export ceia --remote --output ceia.sql`. O arquivo tem os nomes e votos da família; não o coloque no repositório.

## Código

- `src/worker.js`: API e banco de dados (D1).
- `src/ingredients.js`: lê as linhas de ingredientes e soma entre receitas.
- `src/results.js`: apura os votos. `src/schedule.js`: monta o cronograma.
- `public/`: as telas, em JavaScript puro, sem etapa de build.
- `migrations/`: esquema do banco.
