/** 静态 SVG 浏览器；变换仅应用于展示图片，不修改归档。 */
export function setupDiagrams(diagrams) {
  const viewport = document.querySelector('#diagram-viewport');
  const image = document.querySelector('#diagram-image');
  const label = document.querySelector('#zoom-label');
  const status = document.querySelector('#diagram-status');
  let scale = 1, x = 0, y = 0;
  const pointers = new Map();
  function paint() { image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; label.textContent = `${Math.round(scale * 100)}%`; }
  function zoom(value) { scale = Math.max(.5, Math.min(4, value)); paint(); }
  function reset() { scale = 1; x = 0; y = 0; paint(); }
  function select(diagram, button) {
    document.querySelectorAll('#diagram-tabs button').forEach(tab => tab.setAttribute('aria-selected', String(tab === button)));
    image.data = diagram.path; image.setAttribute('aria-label', diagram.title);
    document.querySelector('#diagram-open').href = diagram.path;
    status.textContent = diagram.title; reset();
  }
  diagrams.forEach((diagram, index) => {
    const button = document.createElement('button'); button.textContent = diagram.title; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', 'false');
    button.addEventListener('click', () => select(diagram, button)); document.querySelector('#diagram-tabs').append(button);
    if (!index) select(diagram, button);
  });
  image.addEventListener('load', () => {
    // draw.io 导出含固定像素尺寸；仅调整嵌入文档的显示视口，不写回 SVG 文件。
    const svg = image.contentDocument?.documentElement;
    if (svg?.localName !== 'svg') { status.textContent = '架构图未能以 SVG 文档载入，可在新窗口检查文件。'; return; }
    svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet'); svg.style.colorScheme = 'light';
  });
  image.addEventListener('error', () => { status.textContent = '架构图载入失败，请检查 SVG 文件是否存在。'; });
  document.querySelector('#zoom-in').onclick = () => zoom(scale * 1.2);
  document.querySelector('#zoom-out').onclick = () => zoom(scale / 1.2);
  document.querySelector('#zoom-reset').onclick = reset;
  document.querySelector('#diagram-fullscreen').onclick = async () => {
    const shell = viewport.parentElement;
    if (!shell.requestFullscreen) { status.textContent = '当前浏览器不支持全屏，可在新窗口打开 SVG。'; return; }
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await shell.requestFullscreen(); }
    catch { status.textContent = '浏览器未允许全屏，可在新窗口打开 SVG。'; }
  };
  viewport.addEventListener('wheel', event => { event.preventDefault(); zoom(scale * Math.exp(-event.deltaY * .0015)); }, { passive: false });
  viewport.addEventListener('pointerdown', event => { pointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); viewport.setPointerCapture(event.pointerId); });
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const old = pointers.get(event.pointerId);
    if (pointers.size === 1) { x += event.clientX - old.x; y += event.clientY - old.y; }
    else {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const before = Math.hypot(old.x - other.x, old.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      if (before > 0) zoom(scale * after / before);
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); paint();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => viewport.addEventListener(name, event => pointers.delete(event.pointerId)));
  viewport.addEventListener('keydown', event => {
    if (['+', '=', '-', '0', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault();
    if (event.key === '+' || event.key === '=') zoom(scale * 1.2);
    if (event.key === '-') zoom(scale / 1.2);
    if (event.key === '0') reset();
    if (event.key === 'ArrowLeft') x -= 30;
    if (event.key === 'ArrowRight') x += 30;
    if (event.key === 'ArrowUp') y -= 30;
    if (event.key === 'ArrowDown') y += 30;
    paint();
  });
}
