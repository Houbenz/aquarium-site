import './style.css'
import { Aquarium } from './aquarium/Aquarium'

const yearEl = document.getElementById('year')
if (yearEl) yearEl.textContent = String(new Date().getFullYear())

const container = document.getElementById('aquarium')
if (container) {
  const aquarium = new Aquarium(container)
  window.addEventListener('beforeunload', () => aquarium.dispose())
}

const panels = document.querySelectorAll<HTMLElement>('.glass')
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if (reducedMotion || !('IntersectionObserver' in window)) {
  panels.forEach((p) => p.classList.add('visible'))
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible')
          observer.unobserve(entry.target)
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
  )
  panels.forEach((p) => observer.observe(p))
}
