import { createResumeScene } from './resume-scene.js';

const translated = [...document.querySelectorAll('[data-en]')].map(element => ({ element, ru: element.textContent, en: element.dataset.en }));
const labels = [...document.querySelectorAll('[data-en-label]')].map(element => ({ element, ru: element.getAttribute('aria-label'), en: element.dataset.enLabel }));
function setLanguage(language) {
  document.documentElement.lang = language;
  for (const item of translated) item.element.textContent = item[language];
  for (const item of labels) item.element.setAttribute('aria-label', item[language]);
  document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === language)));
  try { localStorage.setItem('portfolio-language', language); } catch {}
}
let language = 'ru';
try { if (localStorage.getItem('portfolio-language') === 'en') language = 'en'; } catch {}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => setLanguage(button.dataset.language)));
setLanguage(language);
document.querySelector('#print-resume').addEventListener('click', () => window.print());

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
try {
  const scene = createResumeScene(document.querySelector('#resume-scene'), reducedMotion.matches);
  reducedMotion.addEventListener('change', event => scene.setPaused(event.matches));
} catch (error) { console.warn('Resume scene unavailable.', error); }

const links = [...document.querySelectorAll('.resume-sidebar nav a')];
const sections = links.map(link => document.querySelector(link.getAttribute('href')));
let pending = false;
function updateSection() {
  pending = false;
  let active = 0;
  sections.forEach((section, index) => { if (section.getBoundingClientRect().top <= innerHeight * .35) active = index; });
  links.forEach((link, index) => { if (index === active) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
}
addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(updateSection); } }, { passive: true });
updateSection();
