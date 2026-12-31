// Avoid invalidating text layout or accessibility trees on unchanged frames.
export function setText(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}

export function setAttribute(node, name, value) {
  if (node && node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
}

export function meter(track, fill, trail, label, round = Math.floor) {
  let lastWidth, lastValue, lastMax;
  return (value, max) => {
    const current = round(Math.min(max, Math.max(0, value)));
    const width = Math.round(Math.min(1, Math.max(0, value / max)) * 1000);
    if (width !== lastWidth) {
      fill.style.transform = `scaleX(${width / 1000})`;
      if (trail) trail.style.transform = fill.style.transform;
      lastWidth = width;
    }
    if (current !== lastValue || max !== lastMax) {
      setText(label, current + ' / ' + max);
      setAttribute(track, 'aria-valuemax', max);
      setAttribute(track, 'aria-valuenow', current);
      lastValue = current;
      lastMax = max;
    }
  };
}

export function skillView(chip) {
  const id = chip.dataset.skillId;
  const name = chip.querySelector('.skill-chip-name').textContent;
  const price = chip.querySelector('.skill-chip-cost');
  let previousCost, previousProgress;
  return (selected, cost, soul, casting, progress) => {
    if (cost !== previousCost) {
      setText(price, String(cost));
      setAttribute(chip, 'aria-label', name + ' · ' + cost + ' Soul');
      previousCost = cost;
    }
    chip.classList.toggle('is-selected', id === selected);
    setAttribute(chip, 'aria-pressed', id === selected);
    chip.classList.toggle('is-affordable', soul >= cost);
    const percent = casting === id ? Math.min(100, Math.round(progress * 100)) : 0;
    if (percent !== previousProgress) {
      chip.style.setProperty('--cast', String(percent / 100));
      previousProgress = percent;
    }
  };
}
