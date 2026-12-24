/* LimbicFX — افکت ذره‌ای با PixiJS (vendor محلی: assets/vendor/pixi.min.js)
 * API سراسری: window.LimbicFX = { burst(x, y), celebrate(), sparkle(el) }
 * - canvas تمام‌صفحه با pointer-events:none؛ فقط هنگام افکت فعال است.
 * - بودجه‌ی fps: سقف ۳۰ فریم + سقف ذره‌ی زنده + کاهش خودکار روی دستگاه کند.
 * - prefers-reduced-motion را رعایت می‌کند (بدون ذره).
 * - اگر Pixi لود نشده باشد یا WebGL در دسترس نباشد، بی‌صدا no-op است.
 * ترتیب لود در صفحه: اول assets/vendor/pixi.min.js، بعد این فایل.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  var COLORS = [0xffd93d, 0x58cc02, 0x1cb0f6, 0xff9600, 0xff86d0, 0xa5ed6e];
  var MAX_PARTICLES = 240;   // بودجه‌ی ذره‌ی زنده
  var MAX_FPS = 30;          // بودجه‌ی fps
  var app = null;
  var layer = null;
  var textures = null;
  var particles = [];
  var failed = false;
  var frameEmaMs = 16;       // میانگین متحرک زمان فریم برای کاهش خودکار

  function reducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { return false; }
  }

  function budgetFactor() {
    // روی فریم کند، تعداد ذره‌ی تازه را کم کن تا fps حفظ شود.
    if (frameEmaMs > 34) return 0.35;
    if (frameEmaMs > 24) return 0.6;
    return 1;
  }

  function makeTextures(PIXI) {
    function tex(draw) {
      var g = new PIXI.Graphics();
      draw(g);
      var t = app.renderer.generateTexture(g);
      g.destroy();
      return t;
    }
    return {
      circle: tex(function (g) { g.beginFill(0xffffff); g.drawCircle(8, 8, 8); g.endFill(); }),
      glow: tex(function (g) { g.beginFill(0xffffff, 0.35); g.drawCircle(16, 16, 16); g.endFill(); }),
      rect: tex(function (g) { g.beginFill(0xffffff); g.drawRect(0, 0, 10, 6); g.endFill(); }),
      star: tex(function (g) {
        g.beginFill(0xffffff);
        var pts = [];
        for (var i = 0; i < 10; i++) {
          var r = i % 2 === 0 ? 9 : 4;
          var a = (Math.PI / 5) * i - Math.PI / 2;
          pts.push(10 + Math.cos(a) * r, 10 + Math.sin(a) * r);
        }
        g.drawPolygon(pts);
        g.endFill();
      })
    };
  }

  function ensureApp() {
    if (app) return true;
    if (failed) return false;
    var PIXI = window.PIXI;
    if (!PIXI || !PIXI.Application) { failed = true; return false; } // fallback بی‌صدا
    try {
      app = new PIXI.Application({
        resizeTo: window,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 1.5),
        autoDensity: true,
        powerPreference: 'low-power'
      });
    } catch (e) { failed = true; app = null; return false; }

    var view = app.view;
    view.setAttribute('aria-hidden', 'true');
    view.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;' +
      'pointer-events:none;z-index:9999;display:none;';
    document.body.appendChild(view);

    layer = new PIXI.Container();
    app.stage.addChild(layer);
    textures = makeTextures(PIXI);

    app.ticker.maxFPS = MAX_FPS;
    app.ticker.add(tick);
    app.ticker.stop(); // تا وقتی ذره‌ای نیست، هیچ فریمی رندر نمی‌شود
    return true;
  }

  function spawn(opts) {
    if (particles.length >= MAX_PARTICLES) return;
    var PIXI = window.PIXI;
    var s = new PIXI.Sprite(textures[opts.kind || 'circle']);
    s.anchor.set(0.5);
    s.position.set(opts.x, opts.y);
    s.tint = opts.color;
    s.alpha = opts.alpha != null ? opts.alpha : 1;
    s.scale.set(opts.scale || 1);
    if (opts.glow) s.blendMode = PIXI.BLEND_MODES.ADD;
    layer.addChild(s);
    particles.push({
      s: s,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      gravity: opts.gravity != null ? opts.gravity : 900,
      drag: opts.drag != null ? opts.drag : 0.6,
      spin: opts.spin || 0,
      flutter: opts.flutter || 0,
      age: 0,
      life: opts.life || 0.9,
      baseScale: opts.scale || 1,
      shrink: !!opts.shrink
    });
  }

  function wake() {
    if (!app) return;
    app.view.style.display = 'block';
    if (!app.ticker.started) app.ticker.start();
  }

  function tick(delta) {
    var dt = Math.min(app.ticker.deltaMS / 1000, 0.05);
    frameEmaMs = frameEmaMs * 0.9 + app.ticker.deltaMS * 0.1;
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        layer.removeChild(p.s);
        p.s.destroy();
        particles.splice(i, 1);
        continue;
      }
      var k = Math.pow(p.drag, dt * 60);
      p.vx *= k;
      p.vy = p.vy * k + p.gravity * dt;
      p.s.x += (p.vx + Math.sin(p.age * 9 + i) * p.flutter) * dt;
      p.s.y += p.vy * dt;
      p.s.rotation += p.spin * dt;
      var t = p.age / p.life;
      p.s.alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      if (p.shrink) p.s.scale.set(p.baseScale * (1 - t * 0.7));
    }
    if (particles.length === 0) {
      app.ticker.stop();
      app.view.style.display = 'none';
    }
  }

  function rand(min, max) { return min + Math.random() * (max - min); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  /* انفجار ذره و نور در نقطه‌ی (x, y) نسبت به viewport */
  function burst(x, y) {
    if (reducedMotion() || !ensureApp()) return;
    var n = Math.round(26 * budgetFactor());
    spawn({ x: x, y: y, kind: 'glow', color: 0xffd93d, scale: 4.5, alpha: 0.8,
            glow: true, gravity: 0, drag: 0.8, life: 0.45, shrink: true });
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var speed = rand(120, 420);
      spawn({
        x: x, y: y,
        kind: Math.random() < 0.3 ? 'star' : 'circle',
        color: pick(COLORS),
        scale: rand(0.45, 1.05),
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 140,
        gravity: 820, drag: 0.88,
        spin: rand(-6, 6),
        life: rand(0.65, 1.05), shrink: true
      });
    }
    wake();
  }

  /* کانفتی جشن: دو توپ از گوشه‌های پایین + بارش از بالا */
  function celebrate() {
    if (reducedMotion() || !ensureApp()) return;
    var w = window.innerWidth, h = window.innerHeight;
    var f = budgetFactor();
    var cannons = [ { x: 24, dir: 1 }, { x: w - 24, dir: -1 } ];
    cannons.forEach(function (c) {
      var n = Math.round(42 * f);
      for (var i = 0; i < n; i++) {
        spawn({
          x: c.x, y: h - 16, kind: 'rect', color: pick(COLORS),
          scale: rand(0.8, 1.5),
          vx: c.dir * rand(140, 460), vy: rand(-980, -620),
          gravity: 1050, drag: 0.94,
          spin: rand(-10, 10), flutter: rand(20, 70),
          life: rand(1.5, 2.3)
        });
      }
    });
    var rain = Math.round(36 * f);
    for (var j = 0; j < rain; j++) {
      spawn({
        x: rand(0, w), y: rand(-140, -10), kind: 'rect', color: pick(COLORS),
        scale: rand(0.7, 1.3),
        vx: rand(-40, 40), vy: rand(60, 170),
        gravity: 260, drag: 0.97,
        spin: rand(-8, 8), flutter: rand(30, 90),
        life: rand(2.0, 3.0)
      });
    }
    wake();
  }

  /* برق کوچک دور یک عنصر (خود عنصر یا سلکتور CSS) */
  function sparkle(el) {
    if (reducedMotion() || !ensureApp()) return;
    var node = typeof el === 'string' ? document.querySelector(el) : el;
    if (!node || !node.getBoundingClientRect) return;
    var r = node.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var n = Math.round(12 * budgetFactor());
    for (var i = 0; i < n; i++) {
      var a = (Math.PI * 2 * i) / n + rand(-0.25, 0.25);
      var rx = Math.max(r.width / 2, 18), ry = Math.max(r.height / 2, 18);
      spawn({
        x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry,
        kind: 'star', color: pick([0xffd93d, 0xffffff, 0xa5ed6e]),
        scale: rand(0.5, 0.95),
        vx: Math.cos(a) * rand(24, 70), vy: Math.sin(a) * rand(24, 70) - 46,
        gravity: -60, drag: 0.9, spin: rand(-4, 4),
        life: rand(0.55, 0.9), shrink: true, glow: true
      });
    }
    wake();
  }

  window.LimbicFX = { burst: burst, celebrate: celebrate, sparkle: sparkle };
})();
