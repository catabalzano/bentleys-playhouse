// Media page: filter press releases by type.
(() => {
  const box = document.querySelector('[data-mk-filters]');
  if (!box) return;
  const rows = document.querySelectorAll('.mk-list li[data-type]');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    box.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on); });
    rows.forEach((r) => { r.hidden = !!b.dataset.type && r.dataset.type !== b.dataset.type; });
  });
})();
