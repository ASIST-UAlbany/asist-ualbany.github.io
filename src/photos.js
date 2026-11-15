// Every image in /photos/<album folder>/ is bundled at build time. The folder name sets the date and title:
//   "photos/2026-03-06 Python Workshop/01.jpg"  ->  March 6, 2026, "Python Workshop"
// Photos inside one album are shown in file name order.
const files = import.meta.glob('/photos/*/*.{jpg,jpeg,JPG,JPEG,png,PNG,webp,WEBP,gif,GIF}', {
  eager: true,
  query: '?url',
  import: 'default',
})

function parseAlbum(folder) {
  let base = folder
  let date = null
  const m = base.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) {
    // Local date on purpose, same as flyers.js.
    date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    base = base.slice(m[0].length)
  }
  const title = base.replace(/_+/g, ' ').trim() || 'Photos'
  return { date, title }
}

const albums = new Map()
for (const [path, url] of Object.entries(files)) {
  const [, , folder, name] = path.split('/')
  if (!albums.has(folder)) albums.set(folder, { folder, ...parseAlbum(folder), photos: [] })
  albums.get(folder).photos.push({ name, url })
}

const collator = new Intl.Collator('en', { numeric: true })

// Newest album first, then each album's photos in file name order, flattened into one list.
export const photos = [...albums.values()]
  .sort((a, b) => {
    if (a.date && b.date) return b.date - a.date || collator.compare(a.title, b.title)
    if (a.date) return -1
    if (b.date) return 1
    return collator.compare(a.title, b.title)
  })
  .flatMap((album) =>
    album.photos
      .sort((a, b) => collator.compare(a.name, b.name))
      .map((photo, i) => ({
        url: photo.url,
        title: album.title,
        date: album.date,
        index: i + 1,
        count: album.photos.length,
      })),
  )
