/** The picture or clip that stands for a result or example card: the after side of a before and after box, else its first picture or clip. */
export const cardMedia = (card) => {
  const shot = card.querySelector('.shot') ?? card
  return (
    shot.querySelector(
      '.cmp .after, .cmp > img:not([class]), .cmp > video:not([class])'
    ) ?? shot.querySelector('img, video')
  )
}
