// Tema claro/oscuro y color del taller antes de pintar, para que no parpadee (ver src/lib/theme.ts).
// En archivo aparte: la política de seguridad (CSP) no permite scripts dentro del HTML.
try {
  var mode = (JSON.parse(localStorage.getItem('erp-theme') || '{}').state || {}).mode || 'system'
  if (mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.classList.add('dark')
  var css = localStorage.getItem('erp-brand-css')
  if (css) {
    var style = document.createElement('style')
    style.id = 'brand-theme'
    style.textContent = css
    document.head.appendChild(style)
  }
} catch (e) {}
