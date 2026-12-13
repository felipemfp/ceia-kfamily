// Elege os `seats` mais votados. Empate na última vaga não é sorteado: volta em `tied`.
export function tally(dishes, seats) {
  const ranked = dishes.filter((d) => d.votes > 0).sort((a, b) => b.votes - a.votes);
  const cutoff = ranked[seats - 1]?.votes ?? 0;
  const tie = seats > 0 && ranked[seats]?.votes === cutoff;
  const winners = ranked.slice(0, seats).filter((d) => !tie || d.votes > cutoff).map((d) => d.id);
  return {
    winners,
    tied: tie ? ranked.filter((d) => d.votes === cutoff).map((d) => d.id) : [],
    openSeats: seats - winners.length,
  };
}
