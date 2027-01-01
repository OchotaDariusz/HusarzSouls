import { WORLD_MAPS } from '../scene/WorldMaps.js';
import { ENEMY_TYPES, MAX_POPULATION, MAX_ZONES, guardZone, spawnSettings } from '../systems/SpawnZones.js';

export function createSpawnEditor(modal, options, resize) {
  const toggle = modal?.querySelector('#me-spawns');
  if (!toggle || !options) return { active: false, leave: () => true };
  const { arena, player, spawnStore, onSave } = options;
  const get = id => modal.querySelector('#sz-' + id);
  const panel = modal.querySelector('#spawn-editor');
  const plan = get('plan'), form = get('form'), list = get('list'), fields = get('fields');
  const inputs = [...fields.querySelectorAll('input,select')];
  let draft, selected, radius, dragging;
  let dirty = false;
  const current = () => draft.zones.find(zone => zone.id === selected);
  const field = name => form.elements.namedItem(name);
  for (const [type, name] of Object.entries(ENEMY_TYPES)) field('type').add(new Option(name, type));
  get('limit').max = field('limit').max = MAX_POPULATION;

  function draw() {
    const unit = radius / 100;
    const circle = (point, r, color) =>
      `<circle cx="${point.x}" cy="${point.z}" r="${r}" fill="${color}"/>`;
    const zones = draft.zones.map(zone => {
      const color = !zone.enabled ? '#847f7b' : zone.id === selected ? '#eac782' : '#9ec5c0';
      return `<g transform="translate(${zone.x} ${zone.z})" fill="${color}">
        <circle r="${zone.radius}" pointer-events="none" fill-opacity=".12" stroke="${color}" stroke-width="${unit * .65}"/>
        <circle r="${unit * 5}" data-zone="${zone.id}" style="cursor:move"/>
        <text text-anchor="middle" dy=".35em" font-size="${unit * 5}" fill="#100f14" pointer-events="none">${zone.id}</text>
      </g>`;
    });
    const pos = player.pos;
    plan.innerHTML = `<circle r="${radius}" fill="#201f25" stroke="#927c55" stroke-width="${unit * .5}"/>
      <path d="M-${radius} 0H${radius} M0 -${radius}V${radius}" stroke="#53483b" stroke-width="${unit * .35}"/>
      ${[...arena.obstacles,...arena.hazards].map(o => circle(o, o.radius, '#615953')).join('')}
      <g stroke="#b8b2a6" stroke-width="${unit * .5}">
        ${circle(arena.safeAreaPos, arena.safeAreaRadius + 5, '#464250')}
        ${circle(arena.sanctuaryPos, arena.sanctuaryRadius + 3, 'none')}
      </g>
      ${zones.join('')}
      <rect x="-2" y="-2" width="4" height="4" fill="white" pointer-events="none"
        transform="translate(${pos.x} ${pos.z}) scale(${unit}) rotate(45)"/>`;
    const active = draft.zones.filter(z => z.enabled).length;
    get('summary').textContent = !draft.custom ? 'Automatic encounters · up to 5 enemies. Saved zones are inactive.'
      : !active || !draft.limit ? 'No enemies will spawn on this map.'
      : `${active} active zone(s) · up to ${draft.limit} living enemies across this map.`;
    if (arena.getWorldMap() === 'tower' && draft.custom) {
      const post = guardZone(draft);
      get('summary').textContent += post ? ' Tower guard in zone ' + post.id + '.'
        : ' Tower sealed. Place an active boss zone within 12 m of (0, 68).';
    }
  }

  function render() {
    const zone = current();
    get('custom').checked = draft.custom;
    get('limit').value = draft.limit;
    get('add').disabled = draft.zones.length >= MAX_ZONES;
    list.replaceChildren(...draft.zones.map(z => new Option(
      `#${z.id} · ${ENEMY_TYPES[z.type]}${z.enabled ? '' : ' (off)'}`, z.id)));
    fields.disabled = list.disabled = !zone;
    fields.hidden = !zone;
    if (zone) {
      list.value = selected;
      for (const input of inputs) {
        if (input.type === 'checkbox') input.checked = zone.enabled;
        else input.value = zone[input.name];
      }
    } else list.add(new Option('No zones yet', ''));
    draw();
  }

  function change() {
    dirty = true;
    get('status').textContent = 'Unsaved changes';
    draft = spawnSettings(draft, radius);
    render();
  }

  function add(x, z) {
    if (draft.zones.length >= MAX_ZONES) return;
    selected = 1;
    while (current()) selected++;
    draft.custom = true;
    draft.zones.push({ id: selected, type: 'cultist', x, z });
    change();
  }

  get('add').onclick = () => {
    const angle = draft.zones.length * 2.4;
    add(Math.round(26 * Math.cos(angle)), Math.round(26 * Math.sin(angle)));
  };
  get('remove').onclick = () => {
    draft.zones = draft.zones.filter(z => z.id !== selected);
    selected = draft.zones[0]?.id;
    change();
  };
  get('reset').onclick = () => {
    draft = spawnSettings(null, radius);
    selected = undefined;
    change();
  };
  list.onchange = () => { selected = Number(list.value); render(); };
  get('custom').onchange = e => { draft.custom = e.target.checked; change(); };
  get('limit').onchange = e => { draft.limit = e.target.valueAsNumber; change(); };
  fields.onchange = ({ target }) => {
    current()[target.name] = target.type === 'checkbox' ? target.checked
      : target.type === 'number' ? target.valueAsNumber : target.value;
    change();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const saved = spawnStore.save(draft);
    onSave();
    dirty = false;
    get('status').textContent = saved ? 'Applied and saved on this device.' : 'Applied for this session only. Storage unavailable.';
  };

  function point(event) {
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(plan.getScreenCTM().inverse());
    return { x: Math.round(x), z: Math.round(y) };
  }
  plan.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    // Commit a focused number field before rendering a new selection.
    if (form.contains(document.activeElement)) document.activeElement.blur();
    const { x, z } = point(event);
    if (event.target.dataset.zone) {
      selected = Number(event.target.dataset.zone);
      render();
    } else {
      if (Math.hypot(x, z) > radius || get('add').disabled) return;
      add(x, z);
    }
    dragging = event.pointerId;
    plan.setPointerCapture(dragging);
  };
  plan.onpointermove = event => {
    if (dragging !== event.pointerId) return;
    Object.assign(current(), point(event));
    change();
  };
  plan.onlostpointercapture = () => { dragging = null; };

  function show(active) {
    modal.classList.toggle('editing-spawns', active);
    panel.hidden = !active;
    toggle.textContent = active ? 'BACK TO MODEL' : 'SPAWN ZONES';
    toggle.setAttribute('aria-expanded', String(active));
    modal.querySelector('.me-modal-card').scrollTop = 0;
  }
  function leave() {
    if (panel.hidden) return true;
    if (dirty && !window.confirm('Discard unsaved spawn zone changes?')) return false;
    show(false);
    resize();
    return true;
  }
  toggle.onclick = () => {
    if (!panel.hidden) return leave();
    radius = arena.getWaveRadius(20);
    const edge = Math.floor(radius - 3);
    field('radius').max = edge;
    field('x').max = field('z').max = edge;
    field('x').min = field('z').min = -edge;
    const extent = radius * 1.07;
    plan.setAttribute('viewBox', `${-extent} ${-extent} ${2*extent} ${2*extent}`);
    get('title').textContent = WORLD_MAPS[arena.getWorldMap()].name + ' · Open World';
    draft = spawnStore.read();
    selected = draft.zones[0]?.id;
    dirty = false;
    get('status').textContent = '';
    show(true);
    render();
  };
  return { get active() { return !panel.hidden; }, leave };
}
