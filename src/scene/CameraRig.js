import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 镜头控制：自由旋转/平移/缩放 + 预设镜头平滑过渡。 */
export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, dom);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.screenSpacePanning = false;
    c.minDistance = 24;
    c.maxDistance = 3600;
    c.maxPolarAngle = Math.PI * 0.492;
    c.rotateSpeed = 0.55;
    c.zoomSpeed = 0.9;
    c.panSpeed = 0.9;
    this.flight = null;
    this.onUserMove = () => { this.flight = null; };
    c.addEventListener('start', this.onUserMove);
  }

  flyTo(pos, target, dur = 1.7) {
    this.flight = {
      t: 0, dur,
      p0: this.camera.position.clone(), p1: new THREE.Vector3(...pos),
      t0: this.controls.target.clone(), t1: new THREE.Vector3(...target)
    };
    this.controls.enabled = false;
  }

  update(dt) {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = ease(f.t);
      this.camera.position.lerpVectors(f.p0, f.p1, e);
      this.controls.target.lerpVectors(f.t0, f.t1, e);
      this.camera.lookAt(this.controls.target);
      if (f.t >= 1) { this.flight = null; this.controls.enabled = true; }
    } else {
      this.controls.update();
    }
    if (this.camera.position.y < 4) this.camera.position.y = 4;
  }

  get flying() { return !!this.flight; }
}
