import * as THREE from 'three';

const _v = new THREE.Vector3();

/** 地标标签：HTML 叠加层，每帧把 3D 锚点投影到屏幕。 */
export class Labels {
  constructor(container, anchors) {
    this.container = container;
    this.items = [];
    this.visible = true;
    for (const a of anchors) {
      const el = document.createElement('div');
      el.className = 'lm';
      el.dataset.id = a.id;
      el.innerHTML = `<b>${a.name}</b><i>${a.sub || ''}</i>`;
      container.appendChild(el);
      this.items.push({ el, pos: new THREE.Vector3(a.x, a.y, a.z) });
    }
  }

  setAnchors(anchors) {
    anchors.forEach((a, i) => { if (this.items[i]) this.items[i].pos.set(a.x, a.y, a.z); });
  }

  update(camera, w, h) {
    for (const it of this.items) {
      if (!this.visible) { it.el.style.display = 'none'; continue; }
      _v.copy(it.pos).project(camera);
      const behind = _v.z > 1 || _v.z < -1;
      const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h;
      if (behind || x < -80 || x > w + 80 || y < 40 || y > h + 40) { it.el.style.display = 'none'; continue; }
      const dist = camera.position.distanceTo(it.pos);
      const op = dist > 2600 ? 0.35 : dist > 1700 ? 0.7 : 1;
      it.el.style.display = 'block';
      it.el.style.opacity = op;
      it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
