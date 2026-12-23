// How typed text is compared with names: lower case, accents dropped ("creme" finds "Crème"), the rest as spaces.
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ');
export const wordsOf = (s: string) => plain(s).split(/\s+/).filter(Boolean);
