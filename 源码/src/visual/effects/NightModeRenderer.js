/* =========================================================
 * NightModeRenderer —— 深色模式「静谧星空」
 * 参数与绘制完全对齐参考站幻梦主题：
 *   星星 ×80（三光谱按 1:3:4 权重分布，径向辉光 + 白色核心 + 大星十字光芒）
 *   萤火虫 ×35（暖绿 #60FF80 系，游走物理 + 呼吸辉光）
 *   流星：每 2–12 秒生成 1–4 条，渐变拖尾 + 光晕头
 * ========================================================= */

const STAR_SPECTRA = [
  // 蓝白星（A 型）：大而慢
  { minSize: 2.5, maxSize: 4, colors: ['#FFFFFF', '#E8F0FF', '#D0E0FF'], weight: 1 },
  // 暖白星（F 型）
  { minSize: 1.5, maxSize: 3, colors: ['#FFF8F0', '#FFF0D0', '#FFE8C0'], weight: 3 },
  // 橙星（K 型）：小而密
  { minSize: 0.8, maxSize: 1.8, colors: ['#FFD8B0', '#FFC090', '#FFA870'], weight: 4 },
];

const FIREFLY_COLORS = ['#60FF80', '#50FF70', '#70FF90', '#40FF60', '#80FFA0'];
const COUNTS = { star: 80, firefly: 35 };

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export default class NightModeRenderer {
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this.width = opts.width || 1280;
    this.height = opts.height || 800;
    this.degraded = Boolean(opts.degraded);
    this.time = 0;
    this.lastMeteorAt = -99999; // 首帧即可触发第一条流星
    this.build();
    this.active = { ...COUNTS };
    if (this.degraded) this.setDegraded(true);
  }

  build() {
    const W = this.width;
    const H = this.height;

    // 三光谱按权重取样
    const totalWeight = STAR_SPECTRA.reduce((sum, s) => sum + s.weight, 0);
    const pickSpectrum = () => {
      let roll = Math.random() * totalWeight;
      for (const spectrum of STAR_SPECTRA) {
        roll -= spectrum.weight;
        if (roll <= 0) return spectrum;
      }
      return STAR_SPECTRA[STAR_SPECTRA.length - 1];
    };

    this.stars = [];
    for (let i = 0; i < COUNTS.star; i += 1) {
      const spectrum = pickSpectrum();
      const size = spectrum.minSize + Math.random() * (spectrum.maxSize - spectrum.minSize);
      const big = size > 2.5;
      this.stars.push({
        x: rnd(0, W),
        y: rnd(0, H * 0.85), // 星星集中在上半屏
        size,
        color: pick(spectrum.colors),
        twinkle: rnd(0, Math.PI * 2),
        twinkleSpeed: big ? 0.008 + Math.random() * 0.015 : 0.02 + Math.random() * 0.06,
        hasRays: size > 2 && Math.random() > 0.4,
        rayLength: 2 + size * 1.5 + Math.random() * 3,
        layer: big ? 'near' : 'far',
      });
    }

    this.fireflies = [];
    for (let i = 0; i < COUNTS.firefly; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.3 + Math.random() * 0.8;
      this.fireflies.push({
        x: rnd(0, W),
        y: rnd(0, H),
        size: 1 + Math.random() * 1,
        color: pick(FIREFLY_COLORS),
        glowSize: 5 + Math.random() * 15,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        phase: rnd(0, Math.PI * 2),
        phaseSpeed: 0.03 + Math.random() * 0.05,
        wanderAngle: rnd(0, Math.PI * 2),
        layer: 'near',
      });
    }

    this.meteors = [];
  }

  setDegraded(degraded) {
    this.degraded = degraded;
    const half = (n) => Math.max(1, Math.ceil(n / 2));
    this.active = degraded
      ? { star: half(COUNTS.star), firefly: half(COUNTS.firefly) }
      : { ...COUNTS };
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    for (const p of this.stars) {
      if (p.x > width) p.x = Math.random() * width;
      if (p.y > height) p.y = Math.random() * height;
    }
    for (const p of this.fireflies) {
      if (p.x > width) p.x = Math.random() * width;
      if (p.y > height) p.y = Math.random() * height;
    }
  }

  update(env) {
    const f = Math.min(env.dt / 16.67, 3);
    const speedScale = env.speedScale;
    this.time += env.dt;

    for (let i = 0; i < this.active.star; i += 1) {
      const s = this.stars[i];
      s.twinkle += s.twinkleSpeed * f;
      this.attract(s, env, f);
    }

    // 萤火虫：游走角持续小幅偏转 + 加速，速度钳制（莱维式随机游走）
    for (let i = 0; i < this.active.firefly; i += 1) {
      const fl = this.fireflies[i];
      fl.phase += fl.phaseSpeed * f;
      fl.wanderAngle += (Math.random() - 0.5) * 0.15 * f;
      fl.vx += Math.cos(fl.wanderAngle) * 0.03 * f;
      fl.vy += Math.sin(fl.wanderAngle) * 0.03 * f;
      const maxSpeed = 1.2;
      const speed = Math.sqrt(fl.vx * fl.vx + fl.vy * fl.vy);
      if (speed > maxSpeed) {
        fl.vx = (fl.vx / speed) * maxSpeed;
        fl.vy = (fl.vy / speed) * maxSpeed;
      }
      fl.x += fl.vx * f * speedScale;
      fl.y += fl.vy * f * speedScale;
      // 以 glowSize 为边距环绕
      const margin = fl.glowSize;
      if (fl.x < -margin) fl.x = this.width + margin;
      if (fl.x > this.width + margin) fl.x = -margin;
      if (fl.y < -margin) fl.y = this.height + margin;
      if (fl.y > this.height + margin) fl.y = -margin;
      this.attract(fl, env, f);
    }

    this.updateMeteors(env, f);
  }

  /** 流星：每 2–12 秒一波，30% 概率 2–4 条齐发 */
  updateMeteors(env, f) {
    if (this.time - this.lastMeteorAt > 2000 + Math.random() * 10000) {
      const count = Math.random() > 0.7 ? 2 + Math.floor(Math.random() * 3) : 1;
      const now = this.time;
      for (let k = 0; k < count; k += 1) {
        const angle = Math.PI / 3 + (Math.random() - 0.5) * 0.8;
        const speed = 6 + Math.random() * 12;
        this.meteors.push({
          x: Math.random() * this.width + (k > 0 ? (Math.random() - 0.5) * 200 : 0),
          y: Math.random() * this.height * 0.5 + (k > 0 ? (Math.random() - 0.5) * 100 : 0),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          length: 50 + Math.random() * 100,
          life: 1,
          decay: 0.008 + Math.random() * 0.015,
          width: 1 + Math.random() * 1.5,
          bornAt: now,
        });
      }
      this.lastMeteorAt = this.time;
    }

    for (let i = this.meteors.length - 1; i >= 0; i -= 1) {
      const m = this.meteors[i];
      m.x += m.vx * f * env.speedScale;
      m.y += m.vy * f * env.speedScale;
      m.life -= m.decay * f;
      if (m.life <= 0 || m.x > this.width + 100 || m.y > this.height + 100) {
        this.meteors.splice(i, 1);
      }
    }
  }

  attract(p, env, f) {
    const pointer = env.pointer;
    if (!pointer || !pointer.active || p.layer !== 'near') return;
    const dx = pointer.x - p.x;
    const dy = pointer.y - p.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 120 && dist > 0.001) {
      p.x += (dx / dist) * 0.03 * f;
      p.y += (dy / dist) * 0.03 * f;
    }
  }

  boostOf(p, env) {
    let boost = 0;
    for (const b of env.boosts) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (dx * dx + dy * dy < 10000) {
        const rec = 1 - (env.now - b.t0) / 450;
        if (rec > boost) boost = rec;
      }
    }
    return boost > 0 ? boost : 0;
  }

  draw(env) {
    const ctx = this.ctx;
    for (let i = 0; i < this.active.star; i += 1) this.drawStar(this.stars[i], env);
    for (let i = 0; i < this.active.firefly; i += 1) this.drawFirefly(this.fireflies[i], env);
    this.drawMeteors(env);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** 星星：径向辉光渐变 + 白色核心 + 大星十字光芒 */
  drawStar(s, env) {
    const ctx = this.ctx;
    const tw = Math.sin(s.twinkle);
    const boost = this.boostOf(s, env);
    const alpha = Math.min(1, (0.15 + (tw * 0.5 + 0.5) * 0.85) * env.alphaScale + boost * 0.6);
    const sizeScale = 0.6 + (tw * 0.5 + 0.5) * 0.6;
    const size = s.size * sizeScale;
    const glowR = size * (3 + tw * 2);

    ctx.save();
    ctx.globalAlpha = alpha;
    const gradient = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, glowR);
    gradient.addColorStop(0, s.color);
    gradient.addColorStop(0.2, `${s.color}C0`);
    gradient.addColorStop(0.5, `${s.color}50`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(s.x, s.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
    ctx.fill();

    if (s.hasRays) {
      const ray = s.rayLength * size * (0.7 + tw * 0.5);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = alpha * 0.7;
      ctx.beginPath();
      ctx.moveTo(s.x - ray, s.y);
      ctx.lineTo(s.x + ray, s.y);
      ctx.moveTo(s.x, s.y - ray);
      ctx.lineTo(s.x, s.y + ray);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 萤火虫：暖绿辉光 + 淡绿核心，透明度呼吸 */
  drawFirefly(fl, env) {
    const ctx = this.ctx;
    const breath = 0.3 + Math.sin(fl.phase) * 0.5 + 0.2;
    const boost = this.boostOf(fl, env);
    const glowR = fl.size * 2.5;
    ctx.save();
    const gradient = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, glowR);
    gradient.addColorStop(0, fl.color);
    gradient.addColorStop(0.3, `${fl.color}B0`);
    gradient.addColorStop(1, 'transparent');
    ctx.globalAlpha = Math.min(1, breath * 0.7 * env.alphaScale + boost * 0.5);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.min(1, breath * env.alphaScale + boost * 0.5);
    ctx.fillStyle = '#B0FFB0';
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, fl.size * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 流星：沿速度方向反向的渐变拖尾 + 光晕头 + 白色核心 */
  drawMeteors(env) {
    const ctx = this.ctx;
    for (const m of this.meteors) {
      const tailX = m.x - m.vx * 0.1 * (m.length / 8);
      const tailY = m.y - m.vy * 0.1 * (m.length / 8);
      ctx.save();
      ctx.globalAlpha = Math.min(1, m.life * env.alphaScale);
      const trail = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
      trail.addColorStop(0, 'rgba(255, 255, 255, 1)');
      trail.addColorStop(0.2, 'rgba(230, 240, 255, 0.9)');
      trail.addColorStop(1, 'transparent');
      ctx.strokeStyle = trail;
      ctx.lineWidth = m.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      const head = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 6);
      head.addColorStop(0, 'rgba(255, 255, 255, 1)');
      head.addColorStop(0.3, 'rgba(230, 240, 255, 0.6)');
      head.addColorStop(1, 'transparent');
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
