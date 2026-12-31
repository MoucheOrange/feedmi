// Typographie française : une espace insécable dans les guillemets et devant « : ; ! ? »,
// pour qu'un « » ou un deux-points ne se retrouve jamais seul en début de ligne.
export const frenchSpaces = (t: string) =>
  t
    .replace(/« /g, '«\u00a0')
    .replace(/ »/g, '\u00a0»')
    .replace(/ ([:;!?])/g, '\u00a0$1');
