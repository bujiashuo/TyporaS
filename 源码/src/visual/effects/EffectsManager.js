/* =========================================================
 * EffectsManager —— 幻梦特效系统主控
 * 职责：主题模式检测分发（浅/暗）→ 对应渲染器、
 *       全局 Canvas 生命周期、dt 物理、交互叠加
 *       （点击涟漪 / 鼠标微弱引力 / 聚焦降噪）、
 *       帧率监测与设备降级。
 * ========================================================= */

import DayModeRenderer from './DayModeRenderer.js';
import NightModeRenderer from './NightModeRenderer.js';

const RIPPLE_MS = 600; // 光环持续时间（规格：不超过 600ms）
const BOOST_MS = 500; // 粒子增亮恢复（规格：300–500ms）
const RIPPLE_RADIUS = 80; // 光环最大半径
const BOOST_RADIUS = 100; // 增亮作用半径
const ATTRACT_RADIUS = 120; // 引力作用半径
const ATTRACT_FORCE = 0.03; // 引力强度系数
const LOW_FPS = 45; // 降级阈值
const LOW_FPS_SECONDS = 2; // 持续低于阈值时长

export default class EffectsManager {
  constructor(canvas, initialMode = 'day') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.mode = initialMode === 'night' ? 'night' : 'day';
    this.renderer = null;

    this.reducedMotion = false;
    this.focused = false;

    // 设备降级：低端设备直接以半量启动（对齐参考站判定：核心数 / 内存 / 移动端）
    this.degraded =
      (navigator.hardwareConcurrency || 4) <= 2 ||
      (navigator.deviceMemory !== undefined && navigator.deviceMemory <= 2) ||
      /Mobi|Android/i.test(navigator.userAgent);
    this.glowEnabled = !this.degraded;

    this.pointer = { x: -9999, y: -9999, active: false };
    this.ripples = [];
    this.boosts = [];

    this.rafId = 0;
    this.lastTs = 0;
    this.time = 0;
    this.fps = { frames: 0, acc: 0, low: 0 };

    this.onClick = this.onClick.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerLeave = this.onPointerLeave.bind(this);
    this.onVisibility = this.onVisibility.bind(this);
    this.onResize = this.onResize.bind(this);
    this.loop = this.loop.bind(this);

    window.addEventListener('click', this.onClick);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.resize();
    this.createRenderer();
    if (!this.reducedMotion) this.start();
  }

  createRenderer() {
    const opts = {
      width: this.width,
      height: this.height,
      degraded: this.degraded,
      glow: this.glowEnabled,
    };
    this.renderer =
      this.mode === 'night' ? new NightModeRenderer(this.ctx, opts) : new DayModeRenderer(this.ctx, opts);
    if (this.reducedMotion) this.drawStatic();
  }

  /** 主题模式切换：day ↔ night，重建渲染器 */
  setMode(mode) {
    const next = mode === 'night' ? 'night' : 'day';
    if (next === this.mode && this.renderer) return;
    this.mode = next;
    this.createRenderer();
  }

  setReducedMotion(value) {
    if (this.reducedMotion === value) return;
    this.reducedMotion = value;
    if (value) {
      this.stop();
      this.drawStatic();
    } else {
      this.start();
    }
  }

  /** 编辑器聚焦：全局透明度降至 40%、速度减半（规格效果三） */
  setFocused(value) {
    this.focused = Boolean(value);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.renderer) {
      this.renderer.resize(this.width, this.height);
      if (this.reducedMotion) this.drawStatic();
    }
  }

  onResize() {
    this.resize();
  }

  start() {
    if (this.rafId || this.reducedMotion) return;
    this.lastTs = 0;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  stop() {
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  loop(ts) {
    this.rafId = window.requestAnimationFrame(this.loop);
    // dt 物理：帧间隔归一化，不同刷新率下速度一致
    const dt = this.lastTs ? Math.min(ts - this.lastTs, 50) : 16.67;
    this.lastTs = ts;
    this.update(dt);
    this.draw();
    this.monitorFps(dt);
  }

  update(dt) {
    this.time += dt;
    this.renderer.update({
      dt,
      time: this.time,
      speedScale: this.focused ? 0.5 : 1,
      alphaScale: this.focused ? 0.4 : 1,
      pointer: this.pointer,
      boosts: this.boosts,
      now: performance.now(),
    });
    const now = performance.now();
    this.ripples = this.ripples.filter((r) => now - r.t0 < RIPPLE_MS);
    this.boosts = this.boosts.filter((b) => now - b.t0 < BOOST_MS);
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    this.renderer.draw({
      alphaScale: this.focused ? 0.4 : 1,
      boosts: this.boosts,
      now: performance.now(),
    });

    // 点击涟漪：扩散光环（600ms 淡出）
    const now = performance.now();
    for (const r of this.ripples) {
      const t = (now - r.t0) / RIPPLE_MS;
      ctx.globalAlpha = 0.8 * (1 - t);
      ctx.lineWidth = 2 * (1 - t);
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 10 + t * RIPPLE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** 降低动效：绘制一帧静态画面，不启动 rAF */
  drawStatic() {
    this.renderer.update({
      dt: 0,
      time: 0,
      speedScale: 1,
      alphaScale: 1,
      pointer: { x: -9999, y: -9999, active: false },
      boosts: [],
      now: performance.now(),
    });
    this.draw();
  }

  /* ---------- 交互 ---------- */

  onClick(event) {
    // 交互元素上不触发涟漪
    const target = event.target;
    if (target && target.closest && target.closest('button, a, input, textarea, select, [contenteditable="true"], .popover')) {
      return;
    }
    this.ripples.push({
      x: event.clientX,
      y: event.clientY,
      t0: performance.now(),
      color: this.mode === 'night' ? '#CFE3FF' : '#FF8FAB',
    });
    this.boosts.push({ x: event.clientX, y: event.clientY, t0: performance.now() });
    if (this.ripples.length > 6) this.ripples.shift();
  }

  onPointerMove(event) {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.pointer.active = true;
  }

  onPointerLeave() {
    this.pointer.active = false; // 鼠标离开：引力归零
    this.pointer.x = -9999;
    this.pointer.y = -9999;
  }

  onVisibility() {
    if (document.hidden) {
      this.stop();
    } else if (!this.reducedMotion) {
      this.start();
    }
  }

  /* ---------- 性能监测与降级 ---------- */

  monitorFps(dt) {
    this.fps.frames += 1;
    this.fps.acc += dt;
    if (this.fps.acc >= 1000) {
      const fps = (this.fps.frames * 1000) / this.fps.acc;
      this.fps.frames = 0;
      this.fps.acc = 0;
      if (fps < LOW_FPS) {
        this.fps.low += 1;
        if (this.fps.low >= LOW_FPS_SECONDS && !this.degraded) this.degrade();
      } else {
        this.fps.low = 0;
      }
    }
  }

  /** 低端设备降级：粒子总数减半 + 关闭辉光 */
  degrade() {
    this.degraded = true;
    this.glowEnabled = false;
    if (this.renderer && typeof this.renderer.setDegraded === 'function') {
      this.renderer.setDegraded(true);
    }
  }

  destroy() {
    this.stop();
    window.removeEventListener('click', this.onClick);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer = null;
  }
}
