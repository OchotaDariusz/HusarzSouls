import { CLEARANCE, gatePost, GUARD_RADIUS } from '../systems/SpawnZones.js';

/** Draw static terrain once when the studio opens. SVG coordinates are world X/Z in metres. */
export function createSpawnMap(plan, arena, player, radius) {
  const unit = radius / 100;
  const extent = radius * 1.12;
  const edge = radius - CLEARANCE.wall;
  const tower = arena.getWorldMap() === 'tower';
  const hazards = arena.getOpenWorldHazards();
  const circle = (point, r) => `<circle cx="${point.x}" cy="${point.z}" r="${r}"/>`;
  const obstacles = arena.obstacles.map(o => circle(o, o.radius + CLEARANCE.obstacle)).join('');
  const danger = hazards.map(h => circle(h, h.radius + CLEARANCE.hazard)).join('');
  const ward = circle(arena.safeAreaPos, arena.safeAreaRadius + CLEARANCE.ward);
  const sanctuary = circle(arena.sanctuaryPos, arena.sanctuaryRadius + CLEARANCE.sanctuary);
  plan.setAttribute('viewBox', `${-extent} ${-extent} ${2 * extent} ${2 * extent}`);
  plan.innerHTML = `
    <defs>
      <pattern id="sz-grid" width="10" height="10" patternUnits="userSpaceOnUse">
        <path d="M10 0H0V10" fill="none" stroke="#caa362" stroke-opacity=".22" stroke-width=".5"/>
      </pattern>
      <clipPath id="sz-edge"><circle r="${edge}"/></clipPath>
      <mask id="sz-ground" maskUnits="userSpaceOnUse" x="-${extent}" y="-${extent}" width="${2*extent}" height="${2*extent}">
        <circle r="${edge}" fill="white"/>
        <g fill="black">${ward}${sanctuary}${obstacles}${danger}</g>
      </mask>
    </defs>
    <circle r="${radius}" fill="#393234" stroke="#927c55" stroke-width="${unit * .5}"/>
    <circle r="${edge}" fill="#17161d"/>
    <circle r="${edge}" fill="url(#sz-grid)"/>
    <path d="M-${edge} 0H${edge} M0 -${edge}V${edge}" stroke="#786449" stroke-width="${unit * .35}"/>
    <g fill="#b8b2a6" text-anchor="middle" dominant-baseline="central" font-size="${unit * 6}">
      <text y="-${unit * 106}">−Z</text><text x="${unit * 106}">+X</text>
      <text y="${unit * 106}">+Z</text><text x="-${unit * 106}">−X</text>
    </g>
    <g clip-path="url(#sz-edge)" stroke-width="${unit * .45}">
      <g fill="#615953">${obstacles}</g>
      <g fill="#5c3533" stroke="#ffada2">${danger}</g>
      <g fill="#25464c" stroke="#9ee7ef">${ward}${sanctuary}</g>
      ${tower ? `<g stroke="#eac782" fill="none" stroke-dasharray="${unit * 2}">${circle(gatePost, GUARD_RADIUS)}</g>` : ''}
      <g id="sz-areas"></g>
    </g>
    <g id="sz-pins"></g>
    <rect x="-2" y="-2" width="4" height="4" fill="white" pointer-events="none"
      transform="translate(${player.pos.x} ${player.pos.z}) scale(${unit}) rotate(45)"/>`;

  const areas = plan.querySelector('#sz-areas');
  const pins = plan.querySelector('#sz-pins');
  return (draft, selected) => {
    const fills = [], rims = [], markers = [];
    for (const zone of draft.zones) {
      const active = selected === zone.id;
      const enabled = zone.enabled && draft.custom && draft.limit > 0;
      const color = active ? '#eac782' : enabled ? '#9ec5c0' : '#b8b2a6';
      if (enabled) fills.push(`<g fill="${color}" fill-opacity=".2">${circle(zone, zone.radius)}</g>`);
      rims.push(`<g fill="none" stroke="${color}" stroke-width="${unit * (active ? 1 : .6)}"
        stroke-dasharray="${enabled ? 'none' : unit * 2}">${circle(zone, zone.radius)}</g>`);
      markers.push(`<g data-zone="${zone.id}" transform="translate(${zone.x} ${zone.z})" style="cursor:move">
        <circle r="${unit * 10}" fill="transparent"/>
        <circle r="${unit * 6}" fill="${active ? color : '#201f25'}" stroke="${color}" stroke-width="${unit * .6}"/>
        <text text-anchor="middle" dy=".35em" font-size="${unit * 7}" font-weight="700"
          fill="${active ? '#100f14' : color}">${zone.id}</text>
      </g>`);
    }
    areas.innerHTML = `<g mask="url(#sz-ground)">${fills.join('')}</g>${rims.join('')}`;
    pins.innerHTML = markers.join('');
  };
}
