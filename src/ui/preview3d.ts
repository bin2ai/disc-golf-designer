// three.js preview: the revolved body plus the art as a texture on the top face.
// The real per-color meshes are only built on export (much faster to preview).

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { revolve } from '../core/mesh';
import type { Pt } from '../core/profile';

export class Preview3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private body: THREE.Mesh | null = null;
  private art: THREE.Mesh | null = null;
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.0 });
  private artTex: THREE.CanvasTexture | null = null;
  private raf = 0;
  private lastKey = '';

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0, -330, 260);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 0, -8);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-200, -150, 400);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(250, 300, -100);
    this.scene.add(rim);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize(): void {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Body from the print-coordinate profile; displayed flipped (top face up). */
  setBody(profile: Pt[], flatRadius: number, artDepth: number, diameter: number): void {
    const key = JSON.stringify(profile) + flatRadius;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const m = revolve(profile, 160);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
    geo.setIndex(m.indices);
    geo.computeVertexNormals();
    if (this.body) { this.scene.remove(this.body); this.body.geometry.dispose(); }
    this.body = new THREE.Mesh(geo, this.bodyMat);
    // Print coords -> display: rotate 180° about Y (top face up, art not mirrored).
    this.body.rotation.y = Math.PI;
    this.scene.add(this.body);

    if (this.art) { this.scene.remove(this.art); this.art.geometry.dispose(); }
    const artGeo = new THREE.CircleGeometry(flatRadius, 160);
    const artMat = new THREE.MeshStandardMaterial({ roughness: 0.6, map: this.artTex ?? undefined, polygonOffset: true, polygonOffsetFactor: -2 });
    this.art = new THREE.Mesh(artGeo, artMat);
    this.art.position.z = 0.02;
    this.scene.add(this.art);
    void artDepth;
    const dist = diameter * 1.55;
    if (this.camera.position.length() < 10 || Math.abs(this.camera.position.length() - dist) > dist * 0.6) {
      this.camera.position.set(0, -dist * 0.78, dist * 0.62);
    }
  }

  setBodyColor(hex: string): void {
    this.bodyMat.color.set(hex);
  }

  /** Canvas covering the flat top (square of side 2 * flatRadius). */
  setArt(canvas: HTMLCanvasElement): void {
    if (!this.artTex) {
      this.artTex = new THREE.CanvasTexture(canvas);
      this.artTex.colorSpace = THREE.SRGBColorSpace;
      this.artTex.anisotropy = 4;
    } else {
      this.artTex.image = canvas;
    }
    this.artTex.needsUpdate = true;
    if (this.art) {
      const mat = this.art.material as THREE.MeshStandardMaterial;
      if (mat.map !== this.artTex) { mat.map = this.artTex; mat.needsUpdate = true; }
    }
  }

  snapshotPng(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
