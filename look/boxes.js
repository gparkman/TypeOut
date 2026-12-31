export function wireLabels() {
  document.querySelectorAll('label').forEach(box => {
    const input = box.querySelector('input, textarea');
    if (input) box.addEventListener('pointerdown', e => {
      if (e.target === input || input.disabled) return;
      const at = e.clientX < input.getBoundingClientRect().left ? 0 : input.value.length;
      input.focus(); input.setSelectionRange(at, at);
    });
    if (input) box.addEventListener('mousedown', e => { if (e.target !== input) e.preventDefault(); });
  });
}
