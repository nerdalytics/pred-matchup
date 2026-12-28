// Pin all 1.19.1 references to the same export snapshot.
export const patch = (id) => `https://www.predecessorgame.com/en-US/news/patch-notes/${id}`
export const data = (lines) =>
  'https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L' +
  lines
