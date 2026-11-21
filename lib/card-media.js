/** The picture or clip that stands for a result or example card: the after side of a before and after box, else its first picture or clip. */
export const cardMedia = (card) => {
  const shot = card.querySelector('.shot') ?? card
  return (
    shot.querySelector(
      '.cmp .after, .cmp > img:not([class]), .cmp > video:not([class])'
    ) ?? shot.querySelector('img, video')
  )
}

/** The shape of the file an example card shows, its still unless `full`, as a style; `null` when the size is unknown. */
export const exampleRatio = (ex, { full = false } = {}) => {
  const [width, height] = (!full && ex.poster ? ex.poster_size : ex.size) ?? []
  return width > 0 && height > 0 ? `--ex-ratio:${width} / ${height}` : null
}
