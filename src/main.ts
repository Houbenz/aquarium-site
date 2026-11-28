import '@fontsource-variable/fraunces/full.css'
import './style.css'
import { Desktop } from './desktop/Desktop'

const aquariumEl = document.getElementById('aquarium')
const appEl = document.getElementById('app')

if (aquariumEl && appEl) {
  const desktop = new Desktop(appEl, aquariumEl)
  window.addEventListener('beforeunload', () => desktop.dispose())
}
