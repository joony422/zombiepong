(async () => {
  const canvas = document.getElementById("zombiePong");
  const ctx = canvas.getContext("2d", { alpha: false });
  canvas.tabIndex = 0;

  // Crisp internal resolution
  const IW = 1100, IH = 700;
  canvas.width = IW;
  canvas.height = IH;

  // Default: crisp for UI/lines/paddles
  ctx.imageSmoothingEnabled = false;

  // =========================
  // RESPONSIVE SCALE (integer scale = crisp)
  // =========================
  function fitCanvasIntegerScale() {
    const maxW = Math.floor(window.innerWidth * 0.95);
    const maxH = Math.floor(window.innerHeight * 0.90);
    const s = Math.max(1, Math.floor(Math.min(maxW / IW, maxH / IH)));
    canvas.style.width = `${IW * s}px`;
    canvas.style.height = `${IH * s}px`;
  }
  window.addEventListener("resize", fitCanvasIntegerScale);
  fitCanvasIntegerScale();

  // Hint click (kept)
  const hint = document.querySelector(".hint");
  if (hint) {
    hint.addEventListener("click", (e) => {
      e.stopPropagation();
      if (window.ENTER_URL) window.location.href = window.ENTER_URL;
    });
  }

  // Stop mobile scroll stealing drag
  canvas.style.touchAction = "none";
  canvas.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

  // Ensure fonts are ready (prevents layout drift)
  try {
    await document.fonts.load('16px "Inter"');
    await document.fonts.load('16px "Press Start 2P"');
    await document.fonts.ready;
  } catch (_) {}

  // =========================
  // STORAGE (wins only)
  // =========================
  const STORE_KEY = "zombie_pong_wins_v100";
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "null"); }
    catch { return null; }
  })();

  let wins1 = saved?.wins1 ?? 0;
  let wins2 = saved?.wins2 ?? 0;

  function persist() {
    localStorage.setItem(STORE_KEY, JSON.stringify({ wins1, wins2 }));
  }

  // =========================
  // SCORE
  // =========================
  let score1 = 0, score2 = 0;
  const POINTS_TO_WIN = 10;

  // =========================
  // LAYOUT
  // =========================
  const HEADER_Y = 94;
  const TOP_DASH_Y = 128;
  const LABEL_Y = 164;
  const SCORE_Y = 208;

  // Taller playfield (harder)
  const PLAY_TOP = 215;
  const PLAY_BOTTOM = IH - 95;

  // Shorter paddles (harder)
  const paddle = { w: 16, h: 170, inset: 150 };

  const p1 = { x: paddle.inset, y: Math.floor((PLAY_TOP + PLAY_BOTTOM - paddle.h) / 2), v: 0, _dragTarget: null };
  const p2 = { x: IW - paddle.inset - paddle.w, y: Math.floor((PLAY_TOP + PLAY_BOTTOM - paddle.h) / 2), v: 0, _dragTarget: null };

  // Dashed line bounds match court
  const COURT_MARGIN = 36;
  const courtLeft = () => (p1.x + paddle.w + COURT_MARGIN);
  const courtRight = () => (p2.x - COURT_MARGIN);

  // Ball position (head drawn at ball.x/y)
  const ball = { x: IW / 2, y: (PLAY_TOP + PLAY_BOTTOM) / 2, vx: 0, vy: 0, r: 9 };

  // =========================
  // HEAD IMAGE + ROTATION
  // =========================
  const headImg = new Image();
  headImg.crossOrigin = "anonymous";
  headImg.src =
    "https://freight.cargo.site/t/original/i/I2692879689870801985651881635047/ChatGPT-Image-Dec-12--2025--09_20_57-AM.png";
  let headReady = false;
  headImg.onload = () => (headReady = true);

  const head = {
    size: 64,
    angle: 0,
    angVel: 2.2,
    minSpin: 1.6
  };

  // =========================
  // SPINUP AFTER EVERY POINT + MATCH
  // =========================
  let roundState = "spinup"; // "spinup" | "play"
  let spinupTimer = 0;
  let spinupAngVel = 0;

  const SPINUP_MIN = 0.65;
  const SPINUP_MAX = 1.10;
  const SPINUP_SPEED_MIN = 9.0;
  const SPINUP_SPEED_MAX = 13.5;

  function centerBall() {
    ball.x = IW / 2;
    ball.y = (PLAY_TOP + PLAY_BOTTOM) / 2;
  }

  function startSpinup() {
    roundState = "spinup";
    spinupTimer = SPINUP_MIN + Math.random() * (SPINUP_MAX - SPINUP_MIN);

    centerBall();
    ball.vx = 0;
    ball.vy = 0;

    head.angle = 0;

    const s = SPINUP_SPEED_MIN + Math.random() * (SPINUP_SPEED_MAX - SPINUP_SPEED_MIN);
    spinupAngVel = s * (Math.random() < 0.5 ? -1 : 1);
    head.angVel = spinupAngVel;
  }

  function randomServeFromCenter() {
    centerBall();

    const dir = Math.random() < 0.5 ? -1 : 1;
    const base = 440;
    const a = (Math.random() * 0.9 - 0.45);

    ball.vx = dir * base;
    ball.vy = a * base;

    // baseline spin after launch
    head.angVel = 2.2 * (Math.random() < 0.5 ? -1 : 1);
    roundState = "play";
  }

  // Start with spinup
  startSpinup();

  // =========================
  // INPUT (drag)
  // =========================
  const keys = new Set();
  document.addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
  document.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  const focusGame = () => {
    try { canvas.focus({ preventScroll: true }); } catch { canvas.focus(); }
  };

  let dragging = false;
  let dragWhich = null; // "p1" | "p2"
  let dragOffset = 0;

  function clientToWorld(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * IW,
      y: ((clientY - r.top) / r.height) * IH
    };
  }

  canvas.addEventListener("pointerdown", (e) => {
    focusGame();
    dragging = true;

    const { x, y } = clientToWorld(e.clientX, e.clientY);
    dragWhich = (x < IW / 2) ? "p1" : "p2";

    const p = (dragWhich === "p1") ? p1 : p2;
    dragOffset = y - (p.y + paddle.h / 2);

    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || !dragWhich) return;
    const { y } = clientToWorld(e.clientX, e.clientY);
    const p = (dragWhich === "p1") ? p1 : p2;

    const targetCenter = y - dragOffset;
    p._dragTarget = targetCenter - paddle.h / 2;
  });

  function stopDrag() {
    dragging = false;
    dragWhich = null;
    p1._dragTarget = null;
    p2._dragTarget = null;
  }

  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);
  canvas.addEventListener("pointerleave", stopDrag);

  const clamp = (v, mn, mx) => Math.max(mn, Math.min(mx, v));

  // =========================
  // COLLISION
  // =========================
  function collidePaddle(px, py, pw, ph) {
    const cx = clamp(ball.x, px, px + pw);
    const cy = clamp(ball.y, py, py + ph);
    const dx = ball.x - cx;
    const dy = ball.y - cy;

    if (dx * dx + dy * dy <= ball.r * ball.r) {
      ball.x = (ball.vx > 0) ? (px - ball.r - 1) : (px + pw + ball.r + 1);
      ball.vx *= -1;

      const hit = (ball.y - (py + ph / 2)) / (ph / 2);
      ball.vy += hit * 110;

      const max = 720;
      ball.vx = clamp(ball.vx * 1.01, -max, max);
      ball.vy = clamp(ball.vy * 1.01, -max, max);

      // spin kick
      head.angVel += (ball.vx > 0 ? 1 : -1) * (2.2 + Math.abs(hit) * 3.2);
      return true;
    }
    return false;
  }

  // =========================
  // TEXT HELPERS
  // =========================
  // Modern header (Inter / Helvetica style)
  function headerText(str, x, y, size) {
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.font = `${size}px "Inter", "Helvetica Neue", Helvetica, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  // Arcade UI (Press Start 2P)
  function uiText(str, x, y, size, align = "center") {
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.font = `${size}px "Press Start 2P", monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function drawDashedLine(x1, y1, x2, y2, dash, gap, width) {
    ctx.save();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = width;
    ctx.setLineDash([dash, gap]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // =========================
  // DRAW
  // =========================
  function draw() {
    // background
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, IW, IH);

    // header (modern)
    headerText("WELCOME TO MY MIND", IW / 2, HEADER_Y, 34);

    // top dashed line matches court width
    drawDashedLine(courtLeft(), TOP_DASH_Y, courtRight(), TOP_DASH_Y, 26, 18, 6);

    // labels + scores (arcade)
    uiText("PLAYER 1", paddle.inset + 80, LABEL_Y, 12);
    uiText("PLAYER 2", IW - paddle.inset - 80, LABEL_Y, 12);

    uiText(String(score1), paddle.inset + 80, SCORE_Y, 52);
    uiText(String(score2), IW - paddle.inset - 80, SCORE_Y, 52);

    // center dashed line matches play height
    drawDashedLine(IW / 2, PLAY_TOP, IW / 2, PLAY_BOTTOM, 18, 18, 6);

    // paddles (crisp)
    ctx.fillStyle = "#fff";
    ctx.fillRect(Math.round(p1.x), Math.round(p1.y), paddle.w, paddle.h);
    ctx.fillRect(Math.round(p2.x), Math.round(p2.y), paddle.w, paddle.h);

    // head (smooth only for head draw)
    if (headReady) {
      const s = head.size;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      ctx.translate(ball.x, ball.y);
      ctx.rotate(head.angle);
      ctx.drawImage(headImg, -s / 2, -s / 2, s, s);

      ctx.restore();

      // back to crisp
      ctx.imageSmoothingEnabled = false;
    } else {
      ctx.beginPath();
      ctx.arc(Math.round(ball.x), Math.round(ball.y), ball.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // footer (arcade)
    uiText(`P1 WINS ${wins1}    P2 WINS ${wins2}`, IW / 2, IH - 44, 14);
    uiText(`GAME UP TO ${POINTS_TO_WIN}`, IW / 2, IH - 18, 10);
  }

  // =========================
  // PADDLE MOTION + AI
  // =========================
  function applyVelocityPaddle(p, targetY, dt, maxSpeed) {
    const center = p.y + paddle.h / 2;
    const targetCenter = targetY + paddle.h / 2;
    const diff = targetCenter - center;

    const accel = clamp(diff * 34, -1600, 1600);
    p.v += accel * dt;

    p.v *= Math.pow(0.0006, dt);
    p.v = clamp(p.v, -maxSpeed, maxSpeed);

    p.y += p.v * dt;
    p.y = clamp(p.y, PLAY_TOP, PLAY_BOTTOM - paddle.h);
  }

  function predictBallYAtX(targetX) {
    let x = ball.x, y = ball.y, vx = ball.vx, vy = ball.vy;
    if (vx === 0) return y;
    if ((targetX - x) / vx < 0) return y;

    for (let i = 0; i < 8; i++) {
      const t = (targetX - x) / vx;
      if (!isFinite(t) || t < 0) break;

      let y2 = y + vy * t;
      const top = PLAY_TOP + ball.r;
      const bot = PLAY_BOTTOM - ball.r;

      if (y2 >= top && y2 <= bot) return y2;

      if (vy < 0) {
        const tw = (top - y) / vy;
        x += vx * tw; y = top; vy *= -1;
      } else {
        const tw = (bot - y) / vy;
        x += vx * tw; y = bot; vy *= -1;
      }
    }
    return y;
  }

  let aiHold1 = 0, aiHold2 = 0;
  let aiT1 = p1.y, aiT2 = p2.y;

  function pointScored(byPlayer) {
    if (byPlayer === 1) score1++;
    if (byPlayer === 2) score2++;

    // match end
    if (score1 >= POINTS_TO_WIN || score2 >= POINTS_TO_WIN) {
      if (score1 >= POINTS_TO_WIN) wins1++;
      if (score2 >= POINTS_TO_WIN) wins2++;
      persist();
      score1 = 0;
      score2 = 0;
    }

    // spinup every point/match
    startSpinup();
  }

  function update(dt) {
    // rotate head always
    head.angle += head.angVel * dt;

    // spinup state
    if (roundState === "spinup") {
      centerBall();
      ball.vx = 0;
      ball.vy = 0;

      head.angVel = spinupAngVel;

      spinupTimer -= dt;
      if (spinupTimer <= 0) randomServeFromCenter();
      return;
    }

    // AI targets refresh
    const p1User = dragging && dragWhich === "p1" && typeof p1._dragTarget === "number";
    const p2User = dragging && dragWhich === "p2" && typeof p2._dragTarget === "number";

    // P1
    if (p1User) {
      const t = clamp(p1._dragTarget, PLAY_TOP, PLAY_BOTTOM - paddle.h);
      applyVelocityPaddle(p1, t, dt, 760);
    } else {
      aiHold1 -= dt;
      if (aiHold1 <= 0) {
        aiHold1 = 0.10 + Math.random() * 0.08;
        const aim = predictBallYAtX(p1.x);
        const err = (Math.random() * 2 - 1) * 18;
        aiT1 = clamp(aim - paddle.h / 2 + err, PLAY_TOP, PLAY_BOTTOM - paddle.h);
      }
      applyVelocityPaddle(p1, aiT1, dt, 540);
    }

    // P2
    if (p2User) {
      const t = clamp(p2._dragTarget, PLAY_TOP, PLAY_BOTTOM - paddle.h);
      applyVelocityPaddle(p2, t, dt, 760);
    } else {
      aiHold2 -= dt;
      if (aiHold2 <= 0) {
        aiHold2 = 0.10 + Math.random() * 0.08;
        const aim = predictBallYAtX(p2.x);
        const err = (Math.random() * 2 - 1) * 14;
        aiT2 = clamp(aim - paddle.h / 2 + err, PLAY_TOP, PLAY_BOTTOM - paddle.h);
      }
      applyVelocityPaddle(p2, aiT2, dt, 590);
    }

    // ball move
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // bounce
    if (ball.y - ball.r < PLAY_TOP) { ball.y = PLAY_TOP + ball.r; ball.vy *= -1; }
    if (ball.y + ball.r > PLAY_BOTTOM) { ball.y = PLAY_BOTTOM - ball.r; ball.vy *= -1; }

    collidePaddle(p1.x, p1.y, paddle.w, paddle.h);
    collidePaddle(p2.x, p2.y, paddle.w, paddle.h);

    // spin damping
    head.angVel *= Math.pow(0.985, dt * 60);
    if (Math.abs(head.angVel) < head.minSpin) {
      head.angVel = head.minSpin * (head.angVel < 0 ? -1 : 1);
    }

    // scoring
    if (ball.x + ball.r < 0) { pointScored(2); return; }
    if (ball.x - ball.r > IW) { pointScored(1); return; }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
