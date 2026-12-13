// Compara nomes sem ligar para maiúscula, espaço e acento, mas "Vovô" e "Vovó" são pessoas diferentes.
// Usado pela tela e pelo servidor: os dois precisam concordar.
export const nameKey = (name) => name.normalize('NFD')
  .replace(/ô(?![\p{L}\p{M}])/giu, 'ô')
  .replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
export const sameName = (a, b) => nameKey(a) === nameKey(b);
