import { photos } from './photos.js'

const root = document.querySelector('#gallery')

const formatDate = (d) => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

const arrow = (d) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`

function build() {
  const track = el('div', 'carousel-track')
  track.tabIndex = 0
  track.setAttribute('aria-label', 'Photos, use the arrow keys to move between them')

  photos.forEach((photo, i) => {
    const slide = el('figure', 'carousel-slide')
    slide.setAttribute('aria-roledescription', 'slide')
    slide.setAttribute('aria-label', `${i + 1} of ${photos.length}`)
    const img = el('img')
    img.src = photo.url
    img.alt = `${photo.title}, photo ${photo.index} of ${photo.count}`
    img.loading = i < 2 ? 'eager' : 'lazy'
    img.decoding = 'async'
    slide.append(img)
    track.append(slide)
  })

  const prev = el('button', 'carousel-btn prev')
  prev.type = 'button'
  prev.setAttribute('aria-label', 'Previous photo')
  prev.innerHTML = arrow('m15 18-6-6 6-6')

  const next = el('button', 'carousel-btn next')
  next.type = 'button'
  next.setAttribute('aria-label', 'Next photo')
  next.innerHTML = arrow('m9 18 6-6-6-6')

  const stage = el('div', 'carousel-stage')
  stage.append(track, prev, next)

  const title = el('h2')
  const meta = el('p', 'date')
  const counter = el('span', 'carousel-count')
  const caption = el('div', 'carousel-caption')
  const text = el('div')
  text.append(title, meta)
  caption.append(text, counter)
  caption.setAttribute('aria-live', 'polite')

  const carousel = el('section', 'carousel')
  carousel.setAttribute('aria-roledescription', 'carousel')
  carousel.setAttribute('aria-label', 'Event photos')
  carousel.append(stage, caption)

  // Photos start lazy; load the ones next to the current photo early so swiping never shows a blank slide.
  const images = [...track.querySelectorAll('img')]
  function preload(i) {
    for (let j = i - 1; j <= i + 2; j++) {
      if (images[j] && images[j].loading !== 'eager') images[j].loading = 'eager'
    }
  }

  let current = -1
  function show(i) {
    if (i === current) return
    current = i
    preload(i)
    const photo = photos[i]
    title.textContent = photo.title
    meta.textContent = [photo.date && formatDate(photo.date), `Photo ${photo.index} of ${photo.count}`]
      .filter(Boolean)
      .join(' · ')
    counter.textContent = `${i + 1} / ${photos.length}`
    prev.disabled = i === 0
    next.disabled = i === photos.length - 1
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  function go(i) {
    const target = Math.max(0, Math.min(photos.length - 1, i))
    track.scrollTo({ left: target * track.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  prev.addEventListener('click', () => go(current - 1))
  next.addEventListener('click', () => go(current + 1))

  // Swiping and scrolling move the track directly; keep the caption in sync with whatever slide is in view.
  let frame = 0
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => show(Math.round(track.scrollLeft / track.clientWidth)))
  })

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.target.closest('input, textarea, select')) return
    if (e.key === 'ArrowLeft') go(current - 1)
    else if (e.key === 'ArrowRight') go(current + 1)
    else return
    e.preventDefault()
  })

  // Keep the same photo in view if the window is resized.
  window.addEventListener('resize', () => {
    track.scrollTo({ left: current * track.clientWidth, behavior: 'auto' })
  })

  show(0)
  return carousel
}

if (photos.length) {
  root.replaceChildren(build())
} else {
  root.replaceChildren(el('p', 'empty', 'Photos from our events will be posted here soon.'))
}
