// Fixed coordinates keep each engraving identical between visits. Render only on map change.
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const pine = (x, y, size) => `<use href="#fir" transform="translate(${x} ${y}) scale(${size})"/>`;

function tower(x, y, width, height) {
  return `<g transform="translate(${x} ${y})">
    <path d="M0 0 L${width/2} ${-width*1.6} L${width} 0 V${height} H0Z" fill="#17171d"/>
    <path d="M0 0 L${width/2} ${-width*1.6} L${width*.33} 0 V${height} H0Z" fill="#393338"/>
    <path d="M-3 0H${width+3} M${width/2} ${-width*1.6}v-16" stroke="#99805f" stroke-width="2"/>
    ${repeat(3, i => `<path d="M${width*.5} ${10+i*22}v10" stroke="#eac782" opacity="${1-i*.25}" stroke-width="3"/>`)}
  </g>`;
}

function fortress() {
  return `<path fill="#29252a" d="M120 405V270L204 248V206L294 187L450 270L478 405Z"/>
    ${[[166,238,30],[202,209,35],[318,198,34],[255,147,40],[236,242,58],[368,242,28],[417,275,37],[128,288,36]]
      .map(([x,y,w]) => tower(x,y,w,410-y)).join('')}
    <path fill="#14141a" d="M115 403V308L235 290V270H310V302L460 316V414Z"/>
    ${repeat(20,i=>`<rect x="${119+i*17}" y="${301-Math.round(Math.sin(i/6)*13)}" width="10" height="19" fill="#14141a"/>`)}
    <path d="M249 387V341Q250 323 271 312Q292 323 293 341V387" fill="#eac782" stroke="#564031" stroke-width="6"/>
    <path fill="#242127" d="M0 450L75 362L175 349L250 376H296L359 356L450 368L560 475V600H0Z"/>
    <path fill="#8d7254" d="M250 376L155 424L292 455L85 600H253L335 448L189 423L295 376Z"/>`;
}

function thornwatch() {
  return `
    ${tower(246, 171, 68, 232)}
    <path fill="#293535" d="M0 415L240 350H330L560 430V600H0Z"/>
    <path fill="#bf975e" d="M270 354L340 399 188 478 315 600H430L244 475 360 399 287 354Z"/>
    <g fill="#243231">${repeat(34,i => {
      const edge = 50 + i*73%175;
      return pine(i%2 ? edge : 560-edge, 411-edge*.18, .5+i*17%11*.09);
    })}</g>`;
}

function alps() {
  return `<path fill="#46464a" d="M0 368L96 240L144 266L251 117L323 224L372 179L560 378V540H0Z"/>
    <path fill="#26262d" d="M251 117L219 264L247 244L200 361L323 224L372 179L354 269L385 236L371 323L514 412H560L372 179L323 224Z"/>
    <path fill="#c6bcaa" d="M251 117L170 230L219 194L215 219L249 163L283 208L274 178L323 224Z M372 179L324 238L364 212L380 230L379 205L425 237Z"/>
    <path fill="#6b7169" d="M0 509L265 392L560 476V600H0Z"/>
    <path fill="#c8b692" d="M274 397L372 437L224 479L430 600H210L165 467L348 436Z"/>`;
}

function caldera() {
  return `<path fill="#221b20" d="M0 0H560V310L470 160L447 264L410 122L371 173L345 64L225 89L148 200L132 110L74 245L53 177L0 327Z"/>
    <path fill="#4a3030" d="M0 410L146 324L227 235L320 242L410 329L560 407V600H0Z"/>
    <path fill="#ffd28a" d="M227 235L320 242L349 307L338 292L320 332L304 275L289 256L255 294L265 331L222 368L248 327L240 292L262 252L198 271Z"/>
    <path fill="#b45631" d="M0 430L560 339V600H0Z"/>
    ${repeat(24,i=>`<path stroke="#ffcc76" stroke-width="3" d="M${i*113%480} ${431+i*7}h${30+i*3}"/>`)}`;
}

export function battlegroundArt(map) {
  const fire = map === 'volcano';
  const scene = map === 'tower' ? thornwatch() : fire ? caldera() : map === 'highlands' ? alps() : fortress();
  return `<svg viewBox="0 0 560 600" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
    <defs>
      <radialGradient id="dusk" cx="47%" cy="42%" r="62%">
        <stop stop-color="${fire ? '#ffbd69' : '#e3c88a'}"/>
        <stop offset=".48" stop-color="${fire ? '#a54027' : map === 'highlands' ? '#738984' : '#797170'}"/>
        <stop offset="1" stop-color="#18171f"/>
      </radialGradient>
      <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 4L4 0" stroke="#100f14" opacity=".23"/>
      </pattern>
      <path id="fir" d="M0 0L-3 -14L-26 -9L-13 -32L-23 -29L-10 -52L-17 -49L-5 -76L-10 -71L0 -110L10 -71L5 -76L17 -49L10 -52L23 -29L13 -32L26 -9L3 -14Z"/>
    </defs>
    <rect width="560" height="600" fill="url(#dusk)"/>
    ${!fire ? '<circle cx="337" cy="170" r="95" fill="#f3d9a0"/><circle cx="337" cy="170" r="107" fill="none" stroke="#f3d9a0"/>' : ''}
    ${repeat(64,i=>`<circle cx="${i*117%560}" cy="${i*i*31%319}" r="${i%3*.55+.5}" fill="#f5d399"/>`)}
    ${repeat(3,i=>`<path fill="#24242c" opacity=".32" d="M0 600 ${repeat(36,j=>`L${j*16} ${Math.round(270+i*50+Math.sin(j*.55+i)*45+Math.sin(j*3.4)*20)}`)} V600Z"/>`)}
    ${scene}
    ${repeat(3,i=>`<g fill="${['#24232a','#19191f','#100f14'][i]}">
      <path d="M0 ${335+i*54}L${242-i*23} ${484+i*76}L${323+i*26} ${494+i*70}L560 ${336+i*48}V600H0Z"/>
      ${fire ? '' : repeat(40,j=>{
        const edge = j*71%212;
        return pine(j%2 ? edge : 560-edge, 350+i*54+edge*.85, (j%7+2)*.07*(i+1));
      })}</g>`)}
    <rect width="560" height="600" fill="url(#hatch)"/>
  </svg>`;
}
