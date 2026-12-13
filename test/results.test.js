import { describe, expect, it } from 'vitest';
import { tally } from '../src/results.js';
import { schedule } from '../src/schedule.js';

const t = (votes, seats) => {
  const r = tally(Object.entries(votes).map(([id, n]) => ({ id, votes: n })), seats);
  return { winners: r.winners, tied: r.tied, openSeats: r.openSeats };
};

describe('tally', () => {
  it('elege os N mais votados', () =>
    expect(t({ a: 1, b: 5, c: 3 }, 2)).toEqual({ winners: ['b', 'c'], tied: [], openSeats: 0 }));
  it('não sorteia empate na última vaga', () =>
    expect(t({ a: 5, b: 3, c: 3 }, 2)).toEqual({ winners: ['a'], tied: ['b', 'c'], openSeats: 1 }));
  it('empate que cabe nas vagas não é empate', () =>
    expect(t({ a: 3, b: 3, c: 1 }, 2)).toEqual({ winners: ['a', 'b'], tied: [], openSeats: 0 }));
  it('prato sem voto nunca entra', () =>
    expect(t({ a: 2, b: 0, c: 0 }, 2)).toEqual({ winners: ['a'], tied: [], openSeats: 1 }));
  it('ninguém votou', () => expect(t({ a: 0 }, 1)).toEqual({ winners: [], tied: [], openSeats: 1 }));
  it('zero vagas', () => expect(t({ a: 4 }, 0)).toEqual({ winners: [], tied: [], openSeats: 0 }));
  it('menos pratos do que vagas', () => expect(t({ a: 1 }, 3)).toEqual({ winners: ['a'], tied: [], openSeats: 2 }));
});

describe('schedule', () => {
  const dish = (name, prepDays = 0, prepNote = '') => ({ name, prepDays, prepNote });
  it('põe as compras um dia antes do primeiro preparo', () => {
    expect(schedule([dish('Bacalhau', 2, 'Dessalgar'), dish('Rabanada')], '2026-12-24')).toEqual([
      { date: '2026-12-21', tasks: [{ dish: null, text: 'Fazer as compras' }] },
      { date: '2026-12-22', tasks: [{ dish: 'Bacalhau', text: 'Dessalgar' }] },
      { date: '2026-12-24', tasks: [{ dish: 'Bacalhau', text: 'Finalizar e servir' }, { dish: 'Rabanada', text: 'Preparar e servir' }] },
    ]);
  });
  it('atravessa mês e ano', () => {
    expect(schedule([dish('Lentilha', 1)], '2027-01-01').map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
  it('sem pratos, sem cronograma', () => expect(schedule([], '2026-12-24')).toEqual([]));
});
