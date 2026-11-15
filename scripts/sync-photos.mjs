// Copies the chapter's public photo albums from MyInvolvement into photos/, one folder per album.
//
//   node scripts/sync-photos.mjs
//
// Each synced folder holds a hidden .myinvolvement.json that links it to its MyInvolvement album, so a
// folder can be renamed (for example to fix its date) and the next sync keeps the new name.
//
// Safety: all album and photo lists are fetched and checked before anything on disk changes. If the
// feed is down or looks wrong, the script exits with an error and leaves photos/ exactly as it was,
// so the site keeps showing the last good gallery.

import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = process.env.MYINVOLVEMENT_API || 'https://www.myinvolvement.org/api/discovery'
const ORG_ID = Number(process.env.MYINVOLVEMENT_ORG_ID || 380043) // ASIS&T UAlbany on myinvolvement.org
const ROOT = resolve(process.env.PHOTOS_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'photos'))
const MARKER = '.myinvolvement.json'
const PAGE = 50

class FeedError extends Error {}

async function getJson(path, params = {}) {
  const url = new URL(`${API}/${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  let lastError
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'asist-ualbany-site photo sync' },
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) throw new FeedError(`${url} returned HTTP ${res.status}`)
      const type = res.headers.get('content-type') || ''
      if (!type.includes('json')) throw new FeedError(`${url} returned ${type || 'no content type'}, not JSON`)
      return await res.json()
    } catch (err) {
      lastError = err
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt))
    }
  }
  throw lastError instanceof FeedError ? lastError : new FeedError(`${url}: ${lastError.message}`)
}

// Reads every page of a list endpoint and insists the number of items matches totalItems.
async function getAll(path, params = {}) {
  const items = []
  let total = null
  while (total === null || items.length < total) {
    const page = await getJson(path, { ...params, take: PAGE, skip: items.length })
    if (!Array.isArray(page?.items) || !Number.isInteger(page?.totalItems)) {
      throw new FeedError(`${path} returned an unexpected shape`)
    }
    total = page.totalItems
    if (page.items.length === 0) break
    items.push(...page.items)
  }
  if (items.length !== total) throw new FeedError(`${path} listed ${items.length} of ${total} items`)
  return items
}

async function fetchFeed() {
  const albums = (await getAll(`organization/${ORG_ID}/album`)).filter((a) => a.visibility === 'Public')
  if (albums.length === 0) throw new FeedError('MyInvolvement listed no public albums; refusing to treat that as real')

  const feed = []
  for (const album of albums) {
    if (!Number.isInteger(album.id) || typeof album.name !== 'string') throw new FeedError('Album without id or name')
    const photos = await getAll(`organization/${ORG_ID}/photo`, {
      albumId: album.id,
      orderByField: 'id',
      orderByDirection: 'ascending',
    })
    for (const p of photos) {
      // The API has been seen to ignore an album filter and return other albums' photos. Never trust that.
      if (p.albumId !== album.id) throw new FeedError(`Album ${album.id} returned a photo from album ${p.albumId}`)
      if (!Number.isInteger(p.id) || typeof p.image?.fullUrl !== 'string') throw new FeedError(`Photo without image in album ${album.id}`)
    }
    photos.sort((a, b) => a.id - b.id)
    feed.push({ album, photos })
  }
  return feed
}

// "Python Workshop 03/06/2026" -> "2026-03-06 Python Workshop". Without a date in the title, the album's
// activity date is used, which is usually the upload day rather than the event day.
export function folderName(album) {
  let title = album.name
  // Read the date as written ("2025-11-01T10:31:42-04:00"), so the runner's time zone cannot shift it a day.
  const written = String(album.activityDate || album.createdOn || new Date().toISOString()).match(/^(\d{4})-(\d{2})-(\d{2})/)
  let [year, month, day] = written ? written.slice(1).map(Number) : [2000, 1, 1]

  const m = title.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/)
  if (m && Number(m[1]) <= 12 && Number(m[2]) <= 31) {
    month = Number(m[1])
    day = Number(m[2])
    if (m[3]) year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    title = title.replace(m[0], ' ')
  }

  title = title
    .replace(/\s*:\s*/g, ' - ')
    .replace(/[\\/#?%*"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '')
    .slice(0, 90)
    .trim()

  const pad = (n) => String(n).padStart(2, '0')
  return `${year}-${pad(month)}-${pad(day)} ${title || 'Photos'}`
}

async function readMarkers() {
  const byAlbum = new Map()
  if (!existsSync(ROOT)) return byAlbum
  for (const entry of await readdir(ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = join(ROOT, entry.name, MARKER)
    if (!existsSync(file)) continue
    try {
      const marker = JSON.parse(await readFile(file, 'utf8'))
      if (Number.isInteger(marker.albumId)) byAlbum.set(marker.albumId, { folder: entry.name, marker })
    } catch {
      console.warn(`Ignoring unreadable ${entry.name}/${MARKER}`)
    }
  }
  return byAlbum
}

async function download(photo, destBase) {
  // MyInvolvement serves several sizes. 1200px is plenty for the carousel; fall back to 1500px.
  const full = photo.image.fullUrl
  const candidates = [full.replace(/\/1500\.(\w+)$/, '/1200.$1'), full]
  for (const url of [...new Set(candidates)]) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
      if (!res.ok) continue
      const type = res.headers.get('content-type') || ''
      const bytes = Buffer.from(await res.arrayBuffer())
      const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('gif') ? 'gif' : 'jpg'
      const isImage =
        (bytes[0] === 0xff && bytes[1] === 0xd8) || // JPEG
        (bytes[0] === 0x89 && bytes[1] === 0x50) || // PNG
        bytes.subarray(8, 12).toString() === 'WEBP' ||
        bytes.subarray(0, 3).toString() === 'GIF'
      if (!isImage || bytes.length < 1000) continue
      const file = `${destBase}.${ext}`
      await writeFile(`${file}.part`, bytes)
      await rename(`${file}.part`, file)
      return file
    } catch {
      // try the next size
    }
  }
  return null
}

async function main() {
  let feed
  try {
    feed = await fetchFeed()
  } catch (err) {
    console.error(`Photo sync skipped, nothing was changed: ${err.message}`)
    process.exit(1)
  }

  const local = await readMarkers()
  const taken = new Set(existsSync(ROOT) ? await readdir(ROOT) : [])
  const changes = []
  let failed = 0

  for (const { album, photos } of feed) {
    let entry = local.get(album.id)
    if (entry && photos.length === 0 && Object.keys(entry.marker.photos).length) {
      // An album that suddenly lists no photos is more likely a feed hiccup than a real emptying. Keep it.
      console.warn(`"${entry.folder}" listed no photos on MyInvolvement; keeping the local copy`)
      local.delete(album.id)
      continue
    }
    if (!entry) {
      let folder = folderName(album)
      for (let n = 2; taken.has(folder); n++) folder = `${folderName(album)} (${n})`
      taken.add(folder)
      entry = { folder, marker: { albumId: album.id, name: album.name, photos: {} } }
      changes.push(`new album: ${folder}`)
    }
    const dir = join(ROOT, entry.folder)
    await mkdir(dir, { recursive: true })
    const marker = entry.marker
    marker.name = album.name

    const used = Object.values(marker.photos)
    let nextNumber = used.reduce((max, f) => Math.max(max, parseInt(f, 10) || 0), 0) + 1

    for (const photo of photos) {
      if (marker.photos[photo.id]) continue // already synced, or removed on purpose by deleting the file
      const base = join(dir, String(nextNumber).padStart(2, '0'))
      const file = await download(photo, base)
      if (!file) {
        failed++
        console.warn(`Could not download photo ${photo.id} in "${entry.folder}"; will retry next sync`)
        continue
      }
      marker.photos[photo.id] = file.slice(dir.length + 1)
      nextNumber++
      changes.push(`added: ${entry.folder}/${marker.photos[photo.id]}`)
    }

    // Photos removed from the album on MyInvolvement are removed here too.
    const live = new Set(photos.map((p) => String(p.id)))
    for (const [id, file] of Object.entries(marker.photos)) {
      if (live.has(id)) continue
      await rm(join(dir, file), { force: true })
      delete marker.photos[id]
      changes.push(`removed: ${entry.folder}/${file}`)
    }

    await writeFile(join(dir, MARKER), `${JSON.stringify(marker, null, 2)}\n`)
    local.delete(album.id)
  }

  // Whatever is left was synced before but is no longer a public album on MyInvolvement.
  for (const { folder } of local.values()) {
    await rm(join(ROOT, folder), { recursive: true, force: true })
    changes.push(`removed album: ${folder}`)
  }

  const total = feed.reduce((n, f) => n + f.photos.length, 0)
  console.log(`MyInvolvement: ${feed.length} public albums, ${total} photos.`)
  console.log(changes.length ? changes.join('\n') : 'Already up to date.')
  if (failed) console.warn(`${failed} photo(s) failed to download.`)
}

main()
