// Enlace de descarga: cámbialo por la URL del instalador (por ejemplo, un release de GitHub).
const DOWNLOAD_URL = 'https://github.com/Shermie80/rinkel/releases/latest';

document.querySelectorAll('[data-download]').forEach((a) => {
  if (DOWNLOAD_URL) {
    a.href = DOWNLOAD_URL;
  } else {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      a.classList.add('soon');
      const label = a.lastChild;
      const original = label.textContent;
      label.textContent = ' Disponible muy pronto';
      setTimeout(() => (label.textContent = original), 1800);
    });
  }
});

// Resalta en la barra lateral la sección visible.
const links = [...document.querySelectorAll('.nav-link, .nav-sub a')];
const targets = links.map((l) => document.querySelector(l.getAttribute('href'))).filter(Boolean);

const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const id = entry.target.id;
      links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === `#${id}`));
      // Mantiene activa la sección padre mientras se ve una subsección.
      const parent = entry.target.closest('.block');
      if (parent) document.querySelector(`.nav-link[href="#${parent.id}"]`)?.classList.add('active');
    }
  },
  { rootMargin: '-30% 0px -60% 0px' }
);
targets.forEach((t) => observer.observe(t));
