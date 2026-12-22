// Starts the 3D map. If it can't run (no WebGL, a file that didn't arrive, an old browser), the visitor
// gets the place list, the cards and Ask Me Anything instead of a stuck loading screen.
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };

async function withoutMap(err, mainLoaded) {
  console.error(err);
  window.siteHealth?.report(err, 'loading the map', true);   // the page itself says what happened, so no extra note
  $('loader').classList.add('done');
  $('hint').hidden = true;
  if (!mainLoaded) $('fab').hidden = true;   // its buttons belong to the map
  $('btn-here').hidden = true;
  const box = el('section'); box.id = 'nomap';
  const again = el('button', 'Try again'); again.type = 'button'; again.addEventListener('click', () => location.reload());
  box.append(el('h2', 'The 3D map did not load'), el('p', 'The place list and Ask Me Anything still work.'), again);
  $('view').after(box);
  const P = await import('./places.js');
  const get = (f) => fetch(`data/${f}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [places, food, people] = await Promise.all([get('places'), get('restaurants'), get('contacts')]);
  let dir = P.directory;
  if (!dir) dir = P.setupPlaces(places, { goTo: (name) => dir.showCard({ n: name }, true) }, food, people);
  const list = (title, names) => {
    if (!names.length) return;
    const ul = el('ul');
    for (const n of names) { const li = el('li'), b = el('button', n); b.type = 'button'; b.addEventListener('click', () => dir.showCard({ n }, true)); li.append(b); ul.append(li); }
    box.append(el('h3', title), ul);
  };
  list('On campus', (places.places || []).map((p) => p.name));
  list('Restaurants in town', (food.restaurants || []).map((r) => r.name));
}

let mainLoaded = false;
import('./main.js').then((m) => { mainLoaded = true; return m.ready; })
  .then(() => window.siteHealth?.event('map'))
  .catch((err) => withoutMap(err, mainLoaded));
