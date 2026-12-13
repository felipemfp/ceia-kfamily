const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// Do dia das compras até a ceia, o que fazer em cada dia.
export function schedule(dishes, eventDate) {
  if (!dishes.length) return [];
  const days = new Map();
  const add = (before, dish, text) => days.set(before, [...(days.get(before) ?? []), { dish, text }]);
  add(Math.max(...dishes.map((d) => d.prepDays)) + 1, null, 'Fazer as compras');
  for (const d of dishes) {
    if (d.prepDays > 0) add(d.prepDays, d.name, d.prepNote || 'Adiantar o preparo');
    add(0, d.name, d.prepDays > 0 ? 'Finalizar e servir' : 'Preparar e servir');
  }
  return [...days].sort((a, b) => b[0] - a[0]).map(([before, tasks]) => ({ date: shift(eventDate, -before), tasks }));
}
