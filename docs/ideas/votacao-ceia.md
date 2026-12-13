# Votação da Ceia

## Problema
Como poderíamos deixar até 10 pessoas da família escolherem o cardápio da ceia pelo celular, sem dar a quem organiza o trabalho de digitar 20 receitas?

**Sucesso:** todos votam sem pedir ajuda, e a lista de compras fica pronta até 20/12/2026.

## Direção escolhida
Quem organiza cria a votação só com os nomes dos pratos (foto e frase são opcionais) e manda um link no WhatsApp. Cada pessoa diz seu nome e vota em cinco telas: Entrada, Prato principal, Acompanhamentos, Sobremesa e Bebidas. Pode marcar todos os pratos que comeria e avisar "não posso comer".

Durante a votação, a barra mostra só quantos já votaram. Ao encerrar, aparecem as barras por prato, e os N mais votados de cada parte formam o cardápio. Só então o criador cola as receitas, apenas dos vencedores. O site soma os ingredientes, ajusta ao número de pessoas e monta o cronograma de preparo.

Os pratos e as receitas ficam salvos. No ano seguinte, uma votação nova pode começar com os pratos de uma anterior, a partir do código dela.

## Regras decididas
- Cinco partes fixas. O criador define quantos pratos entram em cada uma.
- Vários votos por pessoa em cada parte. Dá para mudar o voto até o encerramento.
- Empate na última vaga não é sorteado: o criador escolhe.
- "Não posso comer" não elimina o prato; avisa o criador.
- Sem cadastro nem senha. O criador tem um link secreto de organizador.
- Quem organiza pode mudar o número de pessoas e as datas depois de criar.
- Várias pessoas podem votar no mesmo aparelho.
- Hospedagem: Cloudflare Workers com banco D1.

## Suposições a validar
- [ ] O criador preenche as receitas dos vencedores a tempo. Teste: cadastrar 3 receitas reais e medir o tempo.
- [ ] Os mais velhos conseguem votar sozinhos. Teste: mandar o link para uma pessoa antes de todo mundo.
- [ ] Ninguém vai votar duas vezes de propósito. Aceito: é família, e os nomes de quem votou ficam visíveis.
- [ ] As receitas coladas seguem "quantidade unidade item". Teste: colar receitas do WhatsApp; linhas não entendidas aparecem sem soma, nunca somem.

## O que pode matar a ideia
- Encerrar tarde demais para comprar e cozinhar. Por isso a votação tem data de encerramento.
- O criador perder o link de organizador. Por isso o link aparece em destaque ao criar e fica salvo no aparelho.

## Escopo
1. Criar, convidar e votar.
2. Acompanhar, encerrar e ver o resultado.
3. Receitas, lista de compras marcável e cronograma.
4. Reaproveitar os pratos de uma votação anterior.

## O que não vamos fazer (e por quê)
- **Login e senha:** afasta os mais velhos e não compensa para 10 pessoas.
- **Catálogo pronto de receitas:** as receitas são da família.
- **Sugestão de pratos pelos convidados:** mais uma etapa num prazo de 11 dias.
- **Dividir pratos entre casas:** uma casa só cozinha.
- **Preços e compra online:** não ajudam a decidir o cardápio.
- **Converter medidas diferentes** (xícara em grama): depende do ingrediente e erraria em silêncio. A lista mostra as duas.
