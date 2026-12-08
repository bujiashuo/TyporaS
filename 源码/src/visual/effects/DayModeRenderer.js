/* =========================================================
 * DayModeRenderer —— 浅色模式「缤纷糖果雨」
 * 参数与绘制完全对齐参考站 illusion.azxt.com 幻梦主题：
 *   彩带 ×35 / 糖果 ×22（圆形·棒棒糖·糖纸三形态）
 *   爱心 ×10 / 星星 ×15（4–5 角）
 * 鲜艳糖果色系 + 白高光 + depth 景深（近大远小、近浓远淡）
 * ========================================================= */

const COLORS = ['#FF6B6B', '#FFA94D', '#FFD43B', '#69DB7C', '#4DABF7', '#9775FA', '#F783AC', '#FF8787', '#FFC078', '#FCC419'];
const CANDY_COLORS = ['#FF6B6B', '#FFA94D', '#FFD43B', '#69DB7C', '#4DABF7', '#9775FA', '#F783AC'];
const HEART_COLORS = ['#FF6B6B', '#F783AC', '#FFA94D', '#FF8787', '#9775FA', '#4DABF7'];
const STAR_COLORS = ['#FFD43B', '#FFA94D', '#FF6B6B', '#69DB7C'];

const COUNTS = { ribbon: 35, candy: 22, heart: 10, star: 15 };

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export default class DayModeRenderer {
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    this.width = opts.width || 1280;
    this.height = opts.height || 800;
    this.degraded = Boolean(opts.degraded);
    this.time = 0;
    this.build();
    this.active = { ...COUNTS };
    if (this.degraded) this.setDegraded(true);
  }

  build() {
    const W = this.width;
    const H = this.height;

    this.ribbons = [];
    for (let i = 0; i < COUNTS.ribbon; i += 1) {
      const depth = Math.random();
      this.ribbons.push({
        x: rnd(0, W),
        y: rnd(-H, H), // 初始散布在视口上方到下方
        speed: 0.6 + depth * 1.5,
        color: pick(COLORS),
        rotation: rnd(0, Math.PI * 2),
        rotationSpeed: rnd(-0.5, 0.5) * 0.12,
        wobble: rnd(0, Math.PI * 2),
        wobbleSpeed: 0.02 + Math.random() * 0.03,
        width: 4 + Math.random() * 6,
        height: 25 + Math.random() * 35,
        depth,
      });
    }

    this.candies = [];
    for (let i = 0; i < COUNTS.candy; i += 1) {
      const depth = Math.random();
      this.candies.push({
        x: rnd(0, W),
        y: rnd(-H, H),
        speed: 0.5 + depth * 1.2,
        color: pick(CANDY_COLORS),
        stripeColor: pick(CANDY_COLORS),
        size: 8 + Math.random() * 12,
        rotation: rnd(0, Math.PI * 2),
        rotationSpeed: rnd(-0.5, 0.5) * 0.1,
        wobble: rnd(0, Math.PI * 2),
        wobbleSpeed: 0.015 + Math.random() * 0.02,
        candyType: Math.floor(Math.random() * 3),
        depth,
      });
    }

    this.hearts = [];
    for (let i = 0; i < COUNTS.heart; i += 1) {
      const depth = Math.random();
      this.hearts.push({
        x: rnd(0, W),
        y: rnd(-H, H),
        speed: 0.4 + depth * 0.8,
        color: pick(HEART_COLORS),
        size: 6 + Math.random() * 10,
        rotation: rnd(-0.5, 0.5) * 0.6,
        rotationSpeed: rnd(-0.5, 0.5) * 0.06,
        wobble: rnd(0, Math.PI * 2),
        wobbleSpeed: 0.02 + Math.random() * 0.02,
        pulse: rnd(0, Math.PI * 2),
        depth,
      });
    }

    this.stars = [];
    for (let i = 0; i < COUNTS.star; i += 1) {
      const depth = Math.random();
      this.stars.push({
        x: rnd(0, W),
        y: rnd(-H, H),
        speed: 0.3 + depth * 0.7,
        color: pick(STAR_COLORS),
        size: 5 + Math.random() * 8,
        rotation: rnd(0, Math.PI * 2),
        rotationSpeed: rnd(-0.5, 0.5) * 0.08,
        wobble: rnd(0, Math.PI * 2),
        wobbleSpeed: 0.01 + Math.random() * 0.02,
        points: 4 + Math.floor(Math.random() * 2),
        depth,
      });
    }
  }

  setDegraded(degraded) {
    this.degraded = degraded;
    const half = (n) => Math.max(1, Math.ceil(n / 2));
    this.active = degraded
      ? { ribbon: half(COUNTS.ribbon), candy: half(COUNTS.candy), heart: half(COUNTS.heart), star: half(COUNTS.star) }
      : { ...COUNTS };
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    for (const list of [this.ribbons, this.candies, this.hearts, this.stars]) {
      for (const p of list) {
        if (p.x > width) p.x = Math.random() * width;
        if (p.y > height + 50) p.y = rnd(-height, 0);
      }
    }
  }

  /** 通用下落物理：速度随 depth 变化，正弦摆动，出底回收 */
  step(p, env) {
    const f = Math.min(env.dt / 16.67, 3);
    const speed = env.speedScale;
    const depthScale = 0.4 + p.depth * 0.6;
    p.y += p.speed * depthScale * f * speed;
    p.wobble += p.wobbleSpeed * f;
    p.x += Math.sin(p.wobble) * 0.8 * f * speed;
    if (p.rotationSpeed !== undefined) p.rotation += p.rotationSpeed * f;
    if (p.pulse !== undefined) p.pulse += 0.05 * f;
    if (p.y > this.height + 50) {
      p.y = -50;
      p.x = Math.random() * this.width;
    }
    if (p.x < -40) p.x = this.width + 40;
    if (p.x > this.width + 40) p.x = -40;
    this.attract(p, env, f);
  }

  attract(p, env, f) {
    const pointer = env.pointer;
    if (!pointer || !pointer.active || p.depth <= 0.55) return; // 仅近景层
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

  /** 最终透明度：景深基准 × 聚焦降噪，点击时向 1.0 趋近 */
  alphaOf(base, p, env) {
    let a = base * env.alphaScale;
    const boost = this.boostOf(p, env);
    if (boost > 0) a = a + (1 - a) * boost;
    return Math.min(1, a);
  }

  update(env) {
    this.time += env.dt;
    for (let i = 0; i < this.active.ribbon; i += 1) this.step(this.ribbons[i], env);
    for (let i = 0; i < this.active.candy; i += 1) this.step(this.candies[i], env);
    for (let i = 0; i < this.active.heart; i += 1) this.step(this.hearts[i], env);
    for (let i = 0; i < this.active.star; i += 1) this.step(this.stars[i], env);
  }

  draw(env) {
    const ctx = this.ctx;
    for (let i = 0; i < this.active.ribbon; i += 1) this.drawRibbon(this.ribbons[i], env);
    for (let i = 0; i < this.active.candy; i += 1) this.drawCandy(this.candies[i], env);
    for (let i = 0; i < this.active.heart; i += 1) this.drawHeart(this.hearts[i], env);
    for (let i = 0; i < this.active.star; i += 1) this.drawDayStar(this.stars[i], env);
    ctx.globalAlpha = 1;
  }

  /** 彩带：填充式缎带形状（贝塞尔收边）+ 白色高光块 */
  drawRibbon(r, env) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.rotation);
    const scale = 0.4 + r.depth * 0.6;
    ctx.globalAlpha = this.alphaOf(0.6 + r.depth * 0.4, r, env);
    ctx.scale(scale, scale);
    const wob = Math.sin(r.wobble) * 4;
    const s = r.width / 2;
    const i = r.height / 2;
    ctx.beginPath();
    ctx.fillStyle = r.color;
    ctx.moveTo(-s + wob, -i);
    ctx.bezierCurveTo(s * 0.5, -i * 0.5 + wob, s, i * 0.5 - wob, s + wob * 0.5, i);
    ctx.lineTo(-s + wob * 0.5, i);
    ctx.bezierCurveTo(-s * 0.8, i * 0.3 + wob, -s * 0.5, -i * 0.3 - wob, -s + wob, -i);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(-s / 2, -i / 2, s * 0.5, i * 0.25);
    ctx.restore();
  }

  /** 糖果：0 圆形条纹糖 / 1 棒棒糖 / 2 糖纸包裹 */
  drawCandy(c, env) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rotation);
    const scale = 0.5 + c.depth * 0.5;
    ctx.globalAlpha = this.alphaOf(0.7 + c.depth * 0.3, c, env);
    ctx.scale(scale, scale);
    const e = c.size;

    if (c.candyType === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, e, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.strokeStyle = c.stripeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e * 0.7, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-e * 0.3, -e * 0.3, e * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.fill();
    } else if (c.candyType === 1) {
      ctx.fillStyle = '#E8D898';
      ctx.fillRect(-1.5, e, 3, e * 1.5);
      ctx.beginPath();
      ctx.arc(0, 0, e, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.strokeStyle = c.stripeColor;
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k += 1) {
        ctx.beginPath();
        ctx.arc(0, 0, e * (0.4 + k * 0.2), 0, Math.PI * 1.5);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, e * 1.5, e * 0.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.strokeStyle = c.stripeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-e * 1.2, 0);
      ctx.quadraticCurveTo(-e * 0.5, -e * 0.5, 0, 0);
      ctx.quadraticCurveTo(e * 0.5, e * 0.5, e * 1.2, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.ellipse(-e * 0.5, -e * 0.2, e * 0.4, e * 0.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 爱心：贝塞尔拼合 + 白色高光 + 脉动 */
  drawHeart(h, env) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rotation);
    const scale = 0.5 + h.depth * 0.5;
    const pulse = 1 + Math.sin(h.pulse) * 0.1;
    ctx.globalAlpha = this.alphaOf(0.6 + h.depth * 0.4, h, env);
    ctx.scale(scale * pulse, scale * pulse);
    const s = h.size;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.bezierCurveTo(-s, -s * 0.3, -s, -s, 0, -s * 0.5);
    ctx.bezierCurveTo(s, -s, s, -s * 0.3, 0, s * 0.3);
    ctx.fillStyle = h.color;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-s * 0.3, -s * 0.4, s * 0.2, s * 0.15, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fill();
    ctx.restore();
  }

  /** 星星：4–5 角 + 白色高光点 */
  drawDayStar(st, env) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.rotation);
    const scale = 0.5 + st.depth * 0.5;
    ctx.globalAlpha = this.alphaOf(0.6 + st.depth * 0.4, st, env);
    ctx.scale(scale, scale);
    const points = st.points;
    const outer = st.size;
    const inner = st.size * 0.5;
    ctx.beginPath();
    for (let k = 0; k < points * 2; k += 1) {
      const rad = k % 2 === 0 ? outer : inner;
      const angle = (k * Math.PI) / points - Math.PI / 2;
      const px = Math.cos(angle) * rad;
      const py = Math.sin(angle) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = st.color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-st.size * 0.2, -st.size * 0.2, st.size * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fill();
    ctx.restore();
  }
}
