/* ============================================================
   SUPER MESKITA — A malemolência sagrada
   Motor do jogo (canvas 2D). Lógica separada da renderização
   para permitir testes headless.
   ============================================================ */
'use strict';

const TILE = 32;
const VIEW_W = 960;
const VIEW_H = 544;
const ROWS = 17;              // 17 * 32 = 544
const GRAVITY = 2200;         // px/s^2
const MOVE_SPEED = 260;
const JUMP_VEL = -760;
const STOMP_BOUNCE = -460;

/* ---------- Nível (mapa de tiles gerado proceduralmente) ---- */
const T = { EMPTY: 0, GROUND: 1, BRICK: 2, PLATFORM: 3, PIPE: 4 };

function buildLevel() {
  const W = 220;
  const grid = Array.from({ length: ROWS }, () => new Array(W).fill(T.EMPTY));
  const set = (c, r, t) => { if (r >= 0 && r < ROWS && c >= 0 && c < W) grid[r][c] = t; };

  // chão com buracos
  const gaps = [[26, 28], [58, 60], [95, 97], [130, 132], [164, 166]];
  for (let c = 0; c < W; c++) {
    const inGap = gaps.some(([a, b]) => c >= a && c <= b);
    if (!inGap) { set(c, 15, T.GROUND); set(c, 16, T.GROUND); }
  }
  // tijolos flutuantes
  const bricks = [[12, 11, 4], [20, 9, 3], [33, 11, 5], [45, 8, 4], [52, 11, 3],
                  [68, 10, 5], [80, 8, 3], [88, 11, 4], [102, 9, 4], [112, 11, 3],
                  [122, 8, 5], [138, 10, 4], [150, 8, 3], [158, 11, 4], [172, 9, 5]];
  for (const [c, r, n] of bricks) for (let i = 0; i < n; i++) set(c + i, r, T.BRICK);
  // canos
  for (const c of [18, 42, 75, 118, 155]) {
    set(c, 13, T.PIPE); set(c + 1, 13, T.PIPE);
    set(c, 14, T.PIPE); set(c + 1, 14, T.PIPE);
  }
  // templo final (plataforma do objetivo)
  for (let c = 196; c < 208; c++) set(c, 12, T.PLATFORM);
  set(196, 13, T.PIPE); set(207, 13, T.PIPE);

  return { grid, W };
}

/* ---------- Aparência do Meskita (baseada na foto de referência) ----
   Paleta extraída por análise de pixels da foto fornecida pelo usuário.
   Ajuste aqui se algum detalhe estiver errado. */
const MESKITA = {
  skin:    '#e3a381',  // tom de pele da foto
  skinShade:'#c98a68',
  hair:    '#14100e',  // cabelo escuro (quase preto)
  hairStyle:'bald',    // 'short' | 'bald' | 'cap' — careca sagrada
  stripes: true,       // camisa listradarubro-preta estilo Flamengo
  shirt:   '#d00000',  // vermelho Flamengo
  shirtAlt:'#111111',  // preto Flamengo
  pants:   '#8a7a5c',  // calça caqui
  shoes:   '#f5f5f0',  // tênis branco
  glasses: true,       // óculos 👓
  mustache:true,       // bigode
  goatee:  true,       // cavanhaque
};

/* ---------- Falas sagradas do Meskita ------------------------ */
const PHRASES = [
  'Odeio beta!',
  'Sou malemolente!',
  'Que delícia, cara, que delícia!',
  'Nada de sobras pra vocês!',
  'Malemolência sagrada!',
  'Hoje tem suco delícia!',
];

/* ---------- Codex: info de cada inimigo (popup 1ª derrota) --- */
const ENEMY_INFO = {
  beta:        { name: 'BETA', color: '#5c677d',
    desc: ['O inimigo jurado da jornada.','Postura ruim, alma ainda pior.','Adora sobras — nunca deixe!','Fraco por natureza.'] },
  peixePeta:   { name: 'PEIXE PETA', color: '#48cae4',
    desc: ['Pula mais que cogumelo.','Não sabe nadar seco.','Pise nele antes que pule','em cima de você.'] },
  betaLetra:   { name: 'BETA — a letra β', color: '#c9184a',
    desc: ['Letra grega amaldiçoada.','Quica nas paredes sem dó.','Origem: Grécia.','Destino: beta.'] },
  beterraba:   { name: 'BETERRABA', color: '#a4133c',
    desc: ['Resistente: aguenta 2 pisões!','Na 1ª pisada fica rápida e brava.','Raiz do mal,','doce por fora.'] },
  betacaroteno:{ name: 'BETACAROTENO', color: '#ff7b00',
    desc: ['Veloz e laranja.','Cheio de vitamina A.','Corre que ele te alcança!','Desvia ou pisão.'] },
};

/* ---------- Sons (WebAudio, no-op em headless) ---------------- */
const Sound = {
  ctx: null,
  init() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      try { this.ctx = new AudioContext(); } catch (e) { /* sem áudio */ }
    }
  },
  beep(freq = 440, dur = 0.09, type = 'square', vol = 0.05, slide = 0) {
    if (!this.ctx) return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), this.ctx.currentTime + dur);
      g.gain.value = vol;
      g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (e) { /* ignora */ }
  },
  play(type) {
    if (!this.ctx) return;
    switch (type) {
      case 'jump':     this.beep(300, 0.12, 'square', 0.04, 300); break;
      case 'land':     this.beep(95, 0.07, 'triangle', 0.04); break;
      case 'stomp':    this.beep(180, 0.15, 'triangle', 0.08, -100); break;
      case 'orange':   this.beep(880, 0.08, 'sine', 0.05, 200); break;
      case 'slice':    this.beep(660, 0.07, 'sine', 0.05); this.beep(990, 0.09, 'sine', 0.05); break;
      case 'mecanico':
      case 'suco':     this.beep(523, 0.1, 'sine', 0.06); this.beep(784, 0.14, 'sine', 0.06); break;
      case 'hurt':     this.beep(140, 0.3, 'sawtooth', 0.07, -80); break;
      case 'info':     this.beep(440, 0.08, 'square', 0.04); this.beep(550, 0.1, 'square', 0.04); break;
      case 'win':      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.beep(f, 0.18, 'square', 0.05), i * 130)); break;
      case 'gameover': [400, 350, 300, 200].forEach((f, i) => setTimeout(() => this.beep(f, 0.25, 'sawtooth', 0.05), i * 200)); break;
    }
  },
};

/* ---------- Helpers ------------------------------------------ */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const aabb = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
// retângulo arredondado (com fallback)
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/* ---------- Inimigos ------------------------------------------ */
let ENEMY_ID = 0;

class Enemy {
  constructor(x, y, kind) {
    this.id = ++ENEMY_ID;
    this.kind = kind;
    this.w = 28; this.h = 28;
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.dead = false;
    this.deadTimer = 0;
    this.hp = 1;
    this.t = Math.random() * 10;
    this.onGround = false;
    if (kind === 'beta')        { this.vx = -70; this.h = 30; this.w = 30; }
    if (kind === 'peixePeta')   { this.h = 26; this.w = 34; this.vx = -50; }
    if (kind === 'betaLetra')   { this.h = 30; this.w = 26; this.vx = 90; this.vy = -350; }
    if (kind === 'beterraba')   { this.h = 28; this.w = 28; this.vx = -35; this.hp = 2; }
    if (kind === 'betacaroteno'){ this.h = 32; this.w = 26; this.vx = -150; }
  }
  get box() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  update(dt, game) {
    this.t += dt;
    if (this.dead) { this.deadTimer -= dt; return; }

    const solidAt = (px, py) => game.tileAt(px, py) !== T.EMPTY;

    if (this.kind === 'peixePeta') {
      // peixe que pula ritmadamente e nada para o lado
      if (this.onGround && this.t % 1.4 < dt) this.vy = -520;
      this.vy += GRAVITY * 0.55 * dt;
      this.x += this.vx * dt;
      if (solidAt(this.x < 0 ? 0 : this.x, this.y + this.h / 2)) this.vx *= -1;
      if (solidAt(this.x + this.w, this.y + this.h / 2)) this.vx *= -1;
    } else if (this.kind === 'betaLetra') {
      // a letra β saltitante quica nas paredes
      this.vy += GRAVITY * 0.9 * dt;
      if (this.onGround) this.vy = -420;
      const nx = this.x + this.vx * dt;
      if (solidAt(nx + (this.vx > 0 ? this.w : 0), this.y + this.h / 2)) this.vx *= -1;
      else this.x = nx;
      if (solidAt(this.x + this.w / 2, this.y + this.h + 2) && this.vy > 0) { /* no-op */ }
    } else if (this.kind === 'betacaroteno') {
      this.vy += GRAVITY * dt;
      if (this.onGround && Math.sin(this.t * 2.2) > 0.98) this.vy = -560;
      const nx = this.x + this.vx * dt;
      if (solidAt(nx + (this.vx > 0 ? this.w : 0), this.y + this.h / 2) ||
          (this.onGround && !solidAt(nx + (this.vx > 0 ? this.w : 0), this.y + this.h + 4))) {
        if (solidAt(nx + (this.vx > 0 ? this.w : 0), this.y + this.h / 2)) this.vx *= -1;
        else this.vx *= -1; // vira na borda p/ não cair no vazio
      } else this.x = nx;
    } else {
      // beta e beterraba: andando, viram em paredes e bordas
      this.vy += GRAVITY * dt;
      const nx = this.x + this.vx * dt;
      const ahead = nx + (this.vx > 0 ? this.w : 0);
      if (solidAt(ahead, this.y + this.h / 2)) this.vx *= -1;
      else if (this.onGround && !solidAt(ahead, this.y + this.h + 4)) this.vx *= -1;
      else this.x = nx;
    }

    // gravidade + colisão vertical com tiles
    const prevBottom = this.y + this.h;
    this.y += this.vy * dt;
    this.onGround = false;
    const bottom = this.y + this.h;
    if (this.vy >= 0) {
      const r = Math.floor(bottom / TILE);
      for (const cx of [this.x + 4, this.x + this.w / 2, this.x + this.w - 4]) {
        if (game.tileAt(cx, bottom - 2) !== T.EMPTY && prevBottom <= r * TILE + 12) {
          this.y = r * TILE - this.h; this.vy = 0; this.onGround = true; break;
        }
      }
    } else {
      const r = Math.floor(this.y / TILE);
      for (const cx of [this.x + 4, this.x + this.w - 4]) {
        if (game.tileAt(cx, this.y) !== T.EMPTY) { this.y = (r + 1) * TILE; this.vy = 0; break; }
      }
    }
    // caiu no abismo
    if (this.y > VIEW_H + 200) this.dead = true, this.deadTimer = 0;
  }

  stomp(game) {
    this.hp -= 1;
    if (this.hp <= 0) {
      this.dead = true; this.deadTimer = 0.6;
      game.onEnemyDefeated(this);
    } else {
      // beterraba: 1ª pisada só assusta (fica rápida)
      this.vx *= 1.8;
      game.score += 50;
    }
  }

  draw(ctx, camX) {
    const x = this.x - camX, y = this.y;
    if (x < -60 || x > VIEW_W + 60) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (!this.dead) {
      // sombra macia no chão
      ctx.fillStyle = 'rgba(0,0,0,.16)';
      ctx.beginPath();
      ctx.ellipse(x + this.w / 2, this.y + this.h + 3, this.w * 0.42, 4, 0, 0, 7);
      ctx.fill();
    }
    if (this.dead) {
      const k = 1 - clamp(this.deadTimer / 0.6, 0, 1);
      ctx.globalAlpha = clamp(this.deadTimer / 0.6, 0, 1);
      ctx.translate(0, -k * 26);        // voa pra cima ao morrer
      ctx.rotate(k * 1.2);              // e gira
    }
    const wob = Math.sin(this.t * 8) * 2; // malemolência do inimigo!
    ctx.translate(x + this.w / 2, y + this.h / 2);
    ctx.rotate(Math.sin(this.t * 5) * 0.08);

    if (this.kind === 'beta') {
      // O BETA: um sujeito de camisa cinza, olhos sonolentos,
      // sobrancelhas tristinhas e postura curvada de quem já desistiu
      const droop = Math.sin(this.t * 4) * 1.5;
      // pernas
      ctx.strokeStyle = '#3d405b'; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-4, 8); ctx.lineTo(-5, 15);
      ctx.moveTo(4, 8); ctx.lineTo(5, 15);
      ctx.stroke();
      ctx.fillStyle = '#22223b';
      ctx.fillRect(-9, 14, 7, 4); ctx.fillRect(2, 14, 7, 4); // tênis escuro
      // corpo curvado (camisa cinza)
      ctx.fillStyle = '#5c677d';
      ctx.fillRect(-9, -3 + droop * 0.3, 18, 13);
      // braços caídos pra baixo (sem energia)
      ctx.strokeStyle = '#5c677d'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-8, 0); ctx.lineTo(-11, 10 + wob * 0.3);
      ctx.moveTo(8, 0); ctx.lineTo(11, 10 - wob * 0.3);
      ctx.stroke();
      ctx.fillStyle = '#e3a381';
      ctx.beginPath(); ctx.arc(-11, 11 + wob * 0.3, 2.5, 0, 7); ctx.arc(11, 11 - wob * 0.3, 2.5, 0, 7); ctx.fill();
      // cabeça
      ctx.fillStyle = '#e3a381';
      ctx.beginPath(); ctx.arc(0, -9 + droop * 0.2, 8.5, 0, 7); ctx.fill();
      // cabelo capengado
      ctx.fillStyle = '#4a3728';
      ctx.beginPath(); ctx.arc(0, -12 + droop * 0.2, 7.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-7, -13 + droop * 0.2, 4, 3); ctx.fillRect(4, -12 + droop * 0.2, 3, 2);
      // olhos sonolentos (palpebra caída)
      ctx.fillStyle = '#fff';
      ctx.fillRect(-6, -11 + droop * 0.2, 5, 4); ctx.fillRect(1, -11 + droop * 0.2, 5, 4);
      ctx.fillStyle = '#000';
      ctx.fillRect(-5, -9.5 + droop * 0.2, 2, 2); ctx.fillRect(2, -9.5 + droop * 0.2, 2, 2);
      ctx.fillStyle = '#e3a381'; // pálpebra cobrindo metade do olho
      ctx.fillRect(-6, -11.5 + droop * 0.2, 5, 2); ctx.fillRect(1, -11.5 + droop * 0.2, 5, 2);
      // sobrancelhas tristes inclinadas
      ctx.strokeStyle = '#4a3728'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, -13 + droop * 0.2); ctx.lineTo(-1, -12 + droop * 0.2);
      ctx.moveTo(6, -13 + droop * 0.2); ctx.lineTo(1, -12 + droop * 0.2);
      ctx.stroke();
      // boquinha desanimada
      ctx.beginPath(); ctx.arc(0, -3 + droop * 0.2, 2.5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    } else if (this.kind === 'peixePeta') {
      // peixe peta: azul esverdeado com cauda
      ctx.fillStyle = '#48cae4';
      ctx.beginPath(); ctx.ellipse(0, 0, 17, 11, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(24, -9 + wob); ctx.lineTo(24, 9 + wob); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(-10, -5, 5, 5);
      ctx.fillStyle = '#000'; ctx.fillRect(-9, -4, 2, 2);
      ctx.fillStyle = '#0096c7';
      ctx.beginPath(); ctx.moveTo(-4, -10); ctx.lineTo(2, -18 + wob); ctx.lineTo(8, -10); ctx.fill();
    } else if (this.kind === 'betaLetra') {
      // a letra β viva
      ctx.fillStyle = '#c9184a';
      ctx.font = 'bold 30px serif'; ctx.textAlign = 'center';
      ctx.fillText('β', 0, 10 + wob * 0.4);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 8px monospace';
      ctx.fillText('•‿•', 0, -6);
    } else if (this.kind === 'beterraba') {
      // beterraba: bolbo roxo com folhas
      ctx.fillStyle = '#a4133c';
      ctx.beginPath(); ctx.ellipse(0, 3, 13, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#2d6a4f';
      ctx.fillRect(-2, -18 + wob * 0.5, 4, 8);
      ctx.fillRect(-8, -15 + wob * 0.5, 4, 6); ctx.fillRect(4, -15 - wob * 0.5, 4, 6);
      ctx.fillStyle = this.hp > 1 ? '#fff' : '#ffccdd';
      ctx.fillRect(-7, -2, 4, 4); ctx.fillRect(3, -2, 4, 4);
      ctx.fillStyle = '#000'; ctx.fillRect(-6, -1, 2, 2); ctx.fillRect(4, -1, 2, 2);
    } else if (this.kind === 'betacaroteno') {
      // betacaroteno: cenoura laranja veloz
      ctx.fillStyle = '#ff7b00';
      ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(-10, -10); ctx.lineTo(10, -10); ctx.fill();
      ctx.fillStyle = '#38b000';
      ctx.fillRect(-6, -16 + wob * 0.4, 4, 7); ctx.fillRect(2, -16 - wob * 0.4, 4, 7);
      ctx.fillStyle = '#fff'; ctx.fillRect(-6, -6, 4, 4); ctx.fillRect(2, -6, 4, 4);
      ctx.fillStyle = '#000'; ctx.fillRect(-5, -5, 2, 2); ctx.fillRect(3, -5, 2, 2);
    }
    ctx.restore();
  }
}

/* ---------- Coletáveis e objetivo ---------------------------- */
class Item {
  constructor(x, y, kind) { this.x = x; this.y = y; this.kind = kind; this.w = 24; this.h = 24; this.t = 0; this.got = false; }
  update(dt) { this.t += dt; }
  get box() { return { x: this.x, y: this.y + Math.sin(this.t * 3) * 4, w: this.w, h: this.h }; }
  draw(ctx, camX) {
    const b = this.box;
    const x = b.x - camX, y = b.y;
    if (x < -80 || x > VIEW_W + 80) return;
    ctx.save();
    if (this.kind === 'laranja' || this.kind === 'fatia') {
      ctx.shadowColor = '#fb8500'; ctx.shadowBlur = 12;
      ctx.fillStyle = this.kind === 'fatia' ? '#ffb703' : '#fb8500';
      ctx.beginPath(); ctx.arc(x + 12, y + 12, 11, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(x + 12, y + 12, 7, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fb8500';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath(); ctx.moveTo(x + 12, y + 12);
        ctx.lineTo(x + 12 + Math.cos(i) * 7, y + 12 + Math.sin(i) * 7); ctx.stroke();
      }
      // brilhinho
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.beginPath(); ctx.arc(x + 8, y + 7, 2, 0, 7); ctx.fill();
    } else if (this.kind === 'mecanico') {
      // Mecânico Mágico: engrenagem dourada girando com brilho
      ctx.translate(x + 16, y + 16);
      ctx.rotate(this.t * 2);
      ctx.shadowColor = '#ffd700'; ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffd700';
      for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-4, -20, 8, 10); }
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#7b2cbf';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText('⚙', 0, 3);
    } else if (this.kind === 'suco') {
      // Copo de Suco de Laranja Delícia
      ctx.shadowColor = '#fb8500'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#fb8500';
      ctx.beginPath();
      ctx.moveTo(x + 3, y + 2); ctx.lineTo(x + 21, y + 2);
      ctx.lineTo(x + 18, y + 26); ctx.lineTo(x + 6, y + 26); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffea00';
      ctx.fillRect(x + 12, y - 8, 3, 14); // canudinho
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x + 21, y + 6, 4, 0, 7); ctx.fill(); // rodela
      ctx.fillStyle = '#fb8500';
      ctx.beginPath(); ctx.arc(x + 21, y + 6, 2.5, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
}

/* ---------- Jogo ---------------------------------------------- */
class MeskitaGame {
  constructor(opts = {}) {
    this.width = VIEW_W;
    this.height = VIEW_H;
    this.ctx = opts.ctx || null;      // null => headless (testes)
    this.keys = opts.keys || {};      // {left,right,jump,restart}
    this.events = [];                 // fila de eventos p/ áudio/testes
    this.reset();
  }

  reset() {
    const { grid, W } = buildLevel();
    this.grid = grid; this.levelW = W;
    this.state = 'intro';             // intro | play | info | win | gameover
    this.score = 0;
    this.lives = 3;
    this.time = 0;
    this.introTimer = 0;
    this.camX = 0;
    this.shake = 0;
    this.speech = null;               // balão de fala {text, timer}
    this.speechTimer = 3;             // cooldown da próxima fala
    this.particles = [];              // confete/poeira
    this.floaters = [];               // textos +100 subindo
    this.killedTypes = new Set();     // codex: tipos já derrotados
    this.infoQueue = [];              // popups pendentes de inimigo
    this.infoKind = null;             // inimigo exibido no popup atual
    this.infoJumpLock = false;        // evita pular direto ao abrir popup

    this.player = {
      x: 3 * TILE, y: 12 * TILE, w: 26, h: 34,
      vx: 0, vy: 0, onGround: false, facing: 1,
      invuln: 0, anim: 0, jumpHeld: false,
      squash: 0, dustT: 0,
    };

    this.enemies = [];
    const spawn = (c, r, kind) => this.enemies.push(new Enemy(c * TILE, r * TILE - 30, kind));
    spawn(10, 15, 'beta'); spawn(16, 12, 'beta'); spawn(24, 15, 'beta');
    spawn(31, 10, 'peixePeta'); spawn(37, 15, 'beta'); spawn(44, 7, 'betaLetra');
    spawn(50, 15, 'beterraba'); spawn(56, 15, 'beta'); spawn(64, 9, 'peixePeta');
    spawn(70, 15, 'betacaroteno'); spawn(78, 15, 'beta'); spawn(84, 10, 'betaLetra');
    spawn(90, 15, 'beterraba'); spawn(100, 15, 'betacaroteno'); spawn(106, 8, 'peixePeta');
    spawn(114, 15, 'beta'); spawn(120, 7, 'beta'); spawn(126, 15, 'betacaroteno');
    spawn(136, 15, 'beterraba'); spawn(142, 9, 'betaLetra'); spawn(148, 15, 'beta');
    spawn(156, 15, 'betacaroteno'); spawn(162, 8, 'peixePeta'); spawn(170, 15, 'beta');
    spawn(176, 15, 'beterraba'); spawn(182, 15, 'beta'); spawn(188, 10, 'betaLetra');

    this.items = [];
    const orange = (c, r) => this.items.push(new Item(c * TILE, r * TILE, 'laranja'));
    for (const [c, r] of [[8, 13], [13, 10], [14, 10], [21, 8], [22, 8], [30, 13],
      [34, 10], [35, 10], [36, 10], [46, 7], [47, 7], [53, 10], [62, 13], [69, 9],
      [70, 9], [81, 7], [89, 10], [90, 10], [103, 8], [104, 8], [105, 8], [113, 10],
      [123, 7], [124, 7], [125, 7], [139, 9], [140, 9], [151, 7], [159, 10],
      [173, 8], [174, 8], [175, 8], [185, 13], [190, 13]]) orange(c, r);

    // O OBJETIVO: Mecânico Mágico + Copo de Suco Delícia no templo final
    this.items.push(new Item(199 * TILE, 10.5 * TILE, 'mecanico'));
    this.items.push(new Item(203 * TILE, 10.5 * TILE, 'suco'));

    this.totalEnemies = this.enemies.length;
    this.defeated = 0;
    this.totalOranges = this.items.filter(i => i.kind === 'laranja').length;
    this.orangesGot = 0;
    this.gotMecanico = false;
    this.gotSuco = false;
    this.winBonus = 0;
  }

  /* ---------- mundo ------------------------------------------ */
  tileAt(px, py) {
    const c = Math.floor(px / TILE), r = Math.floor(py / TILE);
    if (c < 0 || c >= this.levelW) return T.GROUND; // paredes invisíveis nas bordas
    if (r < 0 || r >= ROWS) return T.EMPTY;
    return this.grid[r][c];
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  onEnemyDefeated(e) {
    this.defeated++;
    this.score += 100;
    this.emit('stomp', { kind: e.kind });
    // "não deixar sobra para o beta": inimigo derrotado solta uma fatia de laranja!
    this.items.push(new Item(e.x, e.y - 10, 'fatia'));
    // partículas de confete + pontuação flutuante
    this.burst(e.x + e.w / 2, e.y + e.h / 2, (ENEMY_INFO[e.kind] || {}).color || '#fff');
    this.floaters.push({ x: e.x, y: e.y - 12, text: '+100', life: 1, color: '#ffd166' });
    // 1ª derrota daquele tipo => popup de informação (codex)
    if (!this.killedTypes.has(e.kind)) {
      this.killedTypes.add(e.kind);
      this.infoQueue.push(e.kind);
    }
  }

  burst(x, y, color) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 180;
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
        life: 0.5 + Math.random() * 0.4,
        color: [color, '#ffd166', '#fb8500'][i % 3],
        size: 2 + Math.random() * 3,
      });
    }
  }

  say(text, dur = 2.2) { this.speech = { text, timer: dur }; }

  /* ---------- atualização ------------------------------------- */
  update(dt) {
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    if (this.shake > 0) this.shake -= dt;

    if (this.state === 'intro') {
      this.introTimer += dt;
      this.player.anim += dt; // Meskita já dançando na intro
      if (this.keys.jump) this.state = 'play';
      return;
    }
    if (this.state === 'info') {
      // popup de codex: pausa o mundo até o jogador confirmar
      this.infoT += dt;
      if (this.infoJumpLock && !this.keys.jump) this.infoJumpLock = false;
      if (this.keys.jump && !this.infoJumpLock) { this.state = 'play'; this.emit('infoClose'); }
      return;
    }
    if (this.state === 'win' || this.state === 'gameover') {
      if (this.keys.restart) { this.reset(); this.state = 'play'; }
      return;
    }

    const p = this.player;
    p.anim += dt;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 5);
    // poeira dos pés correndo
    if (p.onGround && Math.abs(p.vx) > 150) {
      p.dustT -= dt;
      if (p.dustT <= 0) {
        p.dustT = 0.14;
        this.particles.push({
          x: p.x + p.w / 2 - p.facing * 10, y: p.y + p.h - 2,
          vx: -p.facing * 50, vy: -35, life: 0.3,
          color: 'rgba(210,190,160,.8)', size: 3,
        });
      }
    }

    /* entrada */
    const acc = MOVE_SPEED * 10;
    if (this.keys.left)  { p.vx = Math.max(p.vx - acc * dt, -MOVE_SPEED); p.facing = -1; }
    else if (this.keys.right) { p.vx = Math.min(p.vx + acc * dt, MOVE_SPEED); p.facing = 1; }
    else p.vx *= Math.pow(0.0001, dt);

    if (this.keys.jump && p.onGround && !p.jumpHeld) {
      p.vy = JUMP_VEL; p.onGround = false; this.emit('jump');
    }
    // pulo variável: soltar o botão corta o pulo
    if (!this.keys.jump && p.vy < -200) p.vy = -200;
    p.jumpHeld = !!this.keys.jump;

    /* física do jogador */
    p.vy += GRAVITY * dt;
    p.vy = Math.min(p.vy, 900);

    // eixo X
    p.x += p.vx * dt;
    p.x = clamp(p.x, 0, (this.levelW - 2) * TILE);
    if (p.vx > 0) {
      if (this.tileAt(p.x + p.w, p.y + 4) !== T.EMPTY || this.tileAt(p.x + p.w, p.y + p.h - 4) !== T.EMPTY) {
        p.x = Math.floor((p.x + p.w) / TILE) * TILE - p.w - 0.01; p.vx = 0;
      }
    } else if (p.vx < 0) {
      if (this.tileAt(p.x, p.y + 4) !== T.EMPTY || this.tileAt(p.x, p.y + p.h - 4) !== T.EMPTY) {
        p.x = Math.floor(p.x / TILE) * TILE + TILE + 0.01; p.vx = 0;
      }
    }

    // eixo Y
    const wasGround = p.onGround, fallSpeed = p.vy;
    p.y += p.vy * dt;
    p.onGround = false;
    if (p.vy >= 0) {
      const r = Math.floor((p.y + p.h) / TILE);
      for (const cx of [p.x + 3, p.x + p.w / 2, p.x + p.w - 3]) {
        if (this.tileAt(cx, p.y + p.h) !== T.EMPTY) {
          p.y = r * TILE - p.h; p.vy = 0; p.onGround = true; break;
        }
      }
    } else {
      const r = Math.floor(p.y / TILE);
      for (const cx of [p.x + 3, p.x + p.w - 3]) {
        if (this.tileAt(cx, p.y) !== T.EMPTY) { p.y = (r + 1) * TILE; p.vy = 0; break; }
      }
    }
    // pouso: squash & stretch + poeira (juice!)
    if (p.onGround && !wasGround && fallSpeed > 420) {
      p.squash = 1;
      this.emit('land');
      for (let i = 0; i < 7; i++) {
        this.particles.push({
          x: p.x + p.w / 2 + (Math.random() - 0.5) * 22, y: p.y + p.h,
          vx: (Math.random() - 0.5) * 130, vy: -30 - Math.random() * 70,
          life: 0.35, color: 'rgba(230,215,190,.85)', size: 3,
        });
      }
    }

    /* queda no abismo */
    if (p.y > VIEW_H + 100) { this.hurt(true); return; }

    /* inimigos */
    for (const e of this.enemies) {
      if (e.dead) { e.deadTimer -= dt; continue; }
      e.update(dt, this);
      if (e.dead || e.deadTimer > 0) continue;
      if (aabb(p, e.box)) {
        const stomp = p.vy > 0 && (p.y + p.h) - e.y < e.h * 0.6;
        if (stomp) {
          e.stomp(this);
          p.vy = STOMP_BOUNCE;
          if (this.keys.jump) p.vy = STOMP_BOUNCE * 1.2;
        } else if (p.invuln <= 0) {
          this.hurt(false, e);
        }
      }
    }
    this.enemies = this.enemies.filter(e => !(e.dead && e.deadTimer <= 0));

    /* itens */
    for (const it of this.items) {
      if (it.got) continue;
      it.update(dt);
      if (aabb(p, it.box)) {
        it.got = true;
        if (it.kind === 'laranja') { this.orangesGot++; this.score += 200; this.emit('orange'); }
        else if (it.kind === 'fatia') { this.score += 300; this.emit('slice'); }
        else if (it.kind === 'mecanico') {
          this.gotMecanico = true; this.score += 1000; this.emit('mecanico');
          this.say('O Mecânico Mágico! É verdade!');
          this.burst(it.x + 12, it.y + 12, '#ffd700');
        }
        else if (it.kind === 'suco') {
          this.gotSuco = true; this.score += 1000; this.emit('suco');
          this.say('Que delícia, cara, que delícia!');
          this.burst(it.x + 12, it.y + 12, '#fb8500');
        }
      }
    }
    this.items = this.items.filter(i => !i.got || i.kind === 'mecanico' || i.kind === 'suco');

    /* vitória: achou o Mecânico Mágico E o copo de suco */
    if (this.gotMecanico && this.gotSuco) {
      this.winBonus = 0;
      if (this.defeated === this.totalEnemies) this.winBonus += 2000;
      if (this.orangesGot === this.totalOranges) this.winBonus += 1000;
      this.score += this.winBonus;
      this.state = 'win';
      this.emit('win');
    }

    /* balão de fala: frases sagradas aleatórias */
    this.speechTimer -= dt;
    if (this.speechTimer <= 0 && !this.speech) {
      this.say(PHRASES[Math.floor(Math.random() * PHRASES.length)]);
      this.speechTimer = 5 + Math.random() * 5;
    }
    if (this.speech) {
      this.speech.timer -= dt;
      if (this.speech.timer <= 0) this.speech = null;
    }

    /* partículas e pontuação flutuante */
    for (const pt of this.particles) {
      pt.vy += 900 * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
    }
    this.particles = this.particles.filter(pt => pt.life > 0);
    for (const fl of this.floaters) { fl.y -= 40 * dt; fl.life -= dt; }
    this.floaters = this.floaters.filter(fl => fl.life > 0);

    /* abre popup de codex (1ª derrota de cada tipo) quando o pé toca o chão */
    if (this.infoQueue.length && p.onGround) {
      this.infoKind = this.infoQueue.shift();
      this.state = 'info';
      this.infoJumpLock = true;
      this.infoT = 0;
      this.emit('info', { kind: this.infoKind });
      return;
    }

    if (this.keys.restart) { this.reset(); this.state = 'play'; }

    /* câmera */
    const target = clamp(p.x - VIEW_W * 0.38, 0, this.levelW * TILE - VIEW_W);
    this.camX += (target - this.camX) * Math.min(1, dt * 8);
  }

  hurt(fell, enemy) {
    const p = this.player;
    this.lives--;
    this.shake = 0.35;
    this.emit('hurt', { fell: !!fell });
    if (this.lives > 0) this.say(['Ai! Sai fora!','Nem ferrando!','Meu cabelo... ops, sou careca!'][Math.floor(Math.random() * 3)], 1.6);
    if (this.lives <= 0) { this.state = 'gameover'; return; }
    p.invuln = 2;
    p.vy = -420;
    p.vx = enemy && enemy.x < p.x ? 260 : -260;
    if (fell) {
      // respawn no último chão seguro
      p.x = Math.max(p.x - 5 * TILE, 3 * TILE);
      p.y = 8 * TILE; p.vy = 0;
    }
  }

  /* ---------- render ------------------------------------------ */
  render(ctx) {
    ctx = ctx || this.ctx;
    if (!ctx) return;
    const camX = this.camX + (this.shake > 0 ? (Math.random() - 0.5) * 10 : 0);

    // céu
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, '#ffb5a7'); sky.addColorStop(0.5, '#fcd5ce'); sky.addColorStop(1, '#a2d2ff');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // sol com brilho
    ctx.save();
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 40;
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath(); ctx.arc(VIEW_W - 110, 90, 34, 0, 7); ctx.fill();
    ctx.restore();

    // montanhas distantes (parallax lento)
    ctx.fillStyle = '#b5838d';
    for (let i = 0; i < 6; i++) {
      const mx = ((i * 420 - camX * 0.15) % (VIEW_W + 500) + VIEW_W + 500) % (VIEW_W + 500) - 250;
      ctx.beginPath();
      ctx.moveTo(mx - 180, 480); ctx.lineTo(mx, 240 + (i % 3) * 40); ctx.lineTo(mx + 180, 480);
      ctx.fill();
    }
    // morros próximos (parallax médio)
    ctx.fillStyle = '#6d9f71';
    for (let i = 0; i < 7; i++) {
      const mx = ((i * 330 - camX * 0.35) % (VIEW_W + 400) + VIEW_W + 400) % (VIEW_W + 400) - 200;
      ctx.beginPath(); ctx.arc(mx, 560, 150 + (i % 2) * 40, Math.PI, 0); ctx.fill();
    }

    // nuvens
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 397 - camX * 0.3) % (VIEW_W + 200) + VIEW_W + 200) % (VIEW_W + 200) - 100;
      const cy = 60 + (i % 3) * 55;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, 7); ctx.arc(cx + 24, cy - 8, 18, 0, 7); ctx.arc(cx + 48, cy, 20, 0, 7);
      ctx.fill();
    }

    // tiles
    const c0 = Math.floor(camX / TILE), c1 = c0 + Math.ceil(VIEW_W / TILE) + 1;
    for (let r = 0; r < ROWS; r++) {
      for (let c = Math.max(0, c0); c < Math.min(this.levelW, c1); c++) {
        const t = this.grid[r][c];
        if (t === T.EMPTY) continue;
        const x = c * TILE - camX, y = r * TILE;
        if (t === T.GROUND) {
          if (r === 15) {
            // terra arredondada com capa de grama em gradiente
            ctx.fillStyle = '#b5654a';
            ctx.fillRect(x, y + 10, TILE, TILE - 10);
            ctx.fillStyle = '#9c4a2f';
            ctx.fillRect(x, y + 22, TILE, 10);
            const gg = ctx.createLinearGradient(0, y, 0, y + 14);
            gg.addColorStop(0, '#90be6d'); gg.addColorStop(1, '#588157');
            ctx.fillStyle = gg;
            rr(ctx, x - 0.5, y, TILE + 1, 14, [7, 7, 3, 3]); ctx.fill();
            // tufos de grama e florzinha
            ctx.fillStyle = '#588157';
            const g1 = (c * 7919) % 24, g2 = (c * 104729) % 28;
            ctx.fillRect(x + 2 + g1, y - 4, 2, 5);
            ctx.fillRect(x + 6 + g2, y - 3, 2, 4);
            if ((c * 31) % 5 === 0) {
              ctx.fillStyle = '#ffd166';
              ctx.beginPath(); ctx.arc(x + 12 + g1, y - 5, 2.5, 0, 7); ctx.fill();
              ctx.fillStyle = '#fff';
              ctx.beginPath(); ctx.arc(x + 12 + g1, y - 5, 1, 0, 7); ctx.fill();
            }
          } else {
            ctx.fillStyle = '#8a3f28';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = 'rgba(0,0,0,.12)';
            ctx.fillRect(x, y, TILE, 4);
          }
        } else if (t === T.BRICK) {
          ctx.fillStyle = '#a63a0d';
          rr(ctx, x, y, TILE, TILE, 6); ctx.fill();
          ctx.fillStyle = '#e07a5f';
          rr(ctx, x + 2, y + 2, TILE - 4, TILE - 6, 5); ctx.fill();
          ctx.strokeStyle = '#a63a0d'; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + TILE / 2, y + 4); ctx.lineTo(x + TILE / 2, y + TILE - 6);
          ctx.moveTo(x + 4, y + TILE / 2); ctx.lineTo(x + TILE - 4, y + TILE / 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,.28)'; // brilho
          rr(ctx, x + 4, y + 4, TILE - 8, 5, 3); ctx.fill();
        } else if (t === T.PLATFORM) {
          ctx.fillStyle = '#7b2cbf';
          rr(ctx, x, y, TILE, TILE, 7); ctx.fill();
          ctx.fillStyle = '#c77dff';
          rr(ctx, x + 2, y + 2, TILE - 4, 9, 5); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.3)';
          rr(ctx, x + 5, y + 4, TILE - 10, 3, 2); ctx.fill();
        } else if (t === T.PIPE) {
          ctx.fillStyle = '#1b4332';
          rr(ctx, x, y, TILE, TILE, 5); ctx.fill();
          ctx.fillStyle = '#2d6a4f';
          rr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, 4); ctx.fill();
          ctx.fillStyle = '#52b788';
          rr(ctx, x + 5, y + 4, 8, TILE - 8, 4); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.2)';
          rr(ctx, x + 17, y + 5, 7, TILE - 10, 4); ctx.fill();
        }
      }
    }

    // itens, inimigos, jogador
    for (const it of this.items) it.draw(ctx, camX);
    for (const e of this.enemies) e.draw(ctx, camX);
    if (this.state !== 'intro') this.drawPlayer(ctx, camX);

    // partículas
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - camX - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // pontuações flutuantes
    ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
    for (const fl of this.floaters) {
      ctx.globalAlpha = clamp(fl.life, 0, 1);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x - camX, fl.y);
    }
    ctx.globalAlpha = 1;

    // balão de fala do Meskita
    this.drawSpeech(ctx, camX);

    // HUD
    this.drawHUD(ctx);

    if (this.state === 'intro') this.drawIntro(ctx);
    if (this.state === 'info') this.drawInfo(ctx);
    if (this.state === 'win') this.drawWin(ctx);
    if (this.state === 'gameover') this.drawGameOver(ctx);
  }

  drawSpeech(ctx, camX) {
    if (!this.speech || this.state !== 'play') return;
    const p = this.player;
    ctx.save();
    ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
    const tw = ctx.measureText(this.speech.text).width;
    const bw = tw + 18, bh = 24;
    let bx = clamp(p.x - camX + p.w / 2 - bw / 2, 6, VIEW_W - bw - 6);
    const by = p.y - 34;
    const fade = clamp(this.speech.timer / 0.3, 0, 1);
    ctx.globalAlpha = fade;
    // bolha
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1a0b2e'; ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 8);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill(); ctx.stroke();
    // rabinho
    ctx.beginPath();
    ctx.moveTo(bx + bw / 2 - 5, by + bh);
    ctx.lineTo(bx + bw / 2 + 5, by + bh);
    ctx.lineTo(bx + bw / 2, by + bh + 7);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a0b2e';
    ctx.fillText(this.speech.text, bx + bw / 2, by + 17);
    ctx.restore();
  }

  drawInfo(ctx) {
    const info = ENEMY_INFO[this.infoKind] || { name: this.infoKind, color: '#fff', desc: [] };
    const t = clamp((this.infoT || 0) * 3, 0, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    const s = 0.85 + 0.15 * ease;
    ctx.save();
    ctx.fillStyle = `rgba(26,11,46,${0.55 * ease})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // animação de entrada: escala com ease-out
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(s, s);
    ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
    ctx.globalAlpha = ease;
    const px = VIEW_W / 2 - 310, py = 100, pw = 620, ph = 340;
    ctx.shadowColor = info.color; ctx.shadowBlur = 30;
    const g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, 'rgba(45,18,80,.97)');
    g.addColorStop(1, 'rgba(18,7,38,.97)');
    ctx.fillStyle = g;
    rr(ctx, px, py, pw, ph, 24); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = info.color; ctx.lineWidth = 3;
    rr(ctx, px, py, pw, ph, 24); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = info.color;
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`NOVO INIMIGO: ${info.name}`, VIEW_W / 2, py + 46);
    // holofote atrás do preview
    const rg = ctx.createRadialGradient(VIEW_W / 2, py + 135, 8, VIEW_W / 2, py + 135, 75);
    rg.addColorStop(0, 'rgba(255,255,255,.3)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(VIEW_W / 2, py + 135, 75, 0, 7); ctx.fill();
    // preview do inimigo bem grande
    const preview = new Enemy(0, 0, this.infoKind);
    preview.t = this.time; preview.dead = false; preview.deadTimer = 0; preview.hp = 2;
    ctx.save();
    ctx.translate(VIEW_W / 2 - preview.w * 1.5, py + 135 - preview.h * 1.5);
    ctx.scale(3, 3);
    preview.draw(ctx, 0);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '16px monospace';
    info.desc.forEach((l, i) => ctx.fillText(l, VIEW_W / 2, py + 215 + i * 26));
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 14px monospace';
    if (Math.floor(this.time * 2) % 2) ctx.fillText('PRESSIONE ESPAÇO PARA CONTINUAR', VIEW_W / 2, py + ph - 16);
    ctx.restore();
  }

  drawPlayer(ctx, camX, dance = false) {
    const p = this.player;
    if (p.invuln > 0 && Math.floor(this.time * 12) % 2 === 0) return; // piscando
    const M = MESKITA;
    const cx = p.x - camX + p.w / 2, cy = p.y + p.h / 2;
    // sombra macia
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.beginPath();
    ctx.ellipse(cx, p.y + p.h + 3, 13, 4, 0, 0, 7);
    ctx.fill();
    ctx.restore();

    const moveAnim = Math.abs(p.vx) > 20 && p.onGround;
    const sway = Math.sin(p.anim * 10) * (dance ? 4.5 : (moveAnim ? 3 : 1.2));
    // squash & stretch — o segredo do juice
    let sx = 1, sy = 1;
    if (p.squash > 0) { sx = 1 + 0.3 * p.squash; sy = 1 - 0.25 * p.squash; }
    else if (!p.onGround) {
      const v = clamp(Math.abs(p.vy) / 900, 0, 1);
      sx = 1 - 0.1 * v; sy = 1 + 0.16 * v;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.rotate(sway * 0.06); // a sagrada malemolência 🕺
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const f = p.facing;
    const step = ((p.onGround && moveAnim) || dance) ? Math.sin(p.anim * 14) * 6 : 0;

    // pernas (calça caqui)
    ctx.strokeStyle = M.pants; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-5, 11); ctx.lineTo(-6 - step, 22);
    ctx.moveTo(5, 11); ctx.lineTo(6 + step, 22);
    ctx.stroke();
    // tênis brancos arredondados
    ctx.fillStyle = M.shoes;
    rr(ctx, -11 - step, 21, 10, 6, 3); ctx.fill();
    rr(ctx, 1 + step, 21, 10, 6, 3); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    rr(ctx, -11 - step, 25, 10, 2, 1); ctx.fill();
    rr(ctx, 1 + step, 25, 10, 2, 1); ctx.fill();

    // corpo: camisa Flamengo arredondada com listras clipadas
    ctx.save();
    rr(ctx, -11, -7, 22, 20, 7);
    ctx.fillStyle = M.shirt;
    ctx.fill();
    ctx.clip();
    if (M.stripes) {
      ctx.fillStyle = M.shirtAlt;
      ctx.fillRect(-11, -7, 22, 4);   // gola preta
      ctx.fillRect(-11, -1, 22, 4);   // faixa
      ctx.fillRect(-11, 6, 22, 4);    // faixa
    }
    ctx.fillStyle = 'rgba(0,0,0,.15)'; // sombreamento lateral
    ctx.fillRect(f > 0 ? 4 : -11, -7, 7, 20);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.5;
    rr(ctx, -11, -7, 22, 20, 7); ctx.stroke();

    // braços malemolentes
    ctx.strokeStyle = M.shirt; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-9, -3); ctx.lineTo(-15, -9 + sway);
    ctx.moveTo(9, -3); ctx.lineTo(15, -9 - sway);
    ctx.stroke();
    ctx.fillStyle = M.skin;
    ctx.beginPath();
    ctx.arc(-15, -9 + sway, 3, 0, 7);
    ctx.arc(15, -9 - sway, 3, 0, 7);
    ctx.fill();

    // cabeça
    ctx.fillStyle = M.skin;
    ctx.beginPath(); ctx.arc(0, -15, 10, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(-10, -14, 2.5, 0, 7); ctx.arc(10, -14, 2.5, 0, 7); ctx.fill(); // orelhas
    // careca sagrada com brilho
    if (M.hairStyle === 'bald') {
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.beginPath(); ctx.ellipse(f * 2, -21, 4, 2.5, -0.4, 0, 7); ctx.fill();
    }
    if (M.hairStyle === 'short') {
      ctx.fillStyle = M.hair;
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI, 0); ctx.fill();
    } else if (M.hairStyle === 'cap') {
      ctx.fillStyle = M.shirtAlt;
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI, 0); ctx.fill();
      rr(ctx, f > 0 ? 0 : -16, -20, 16, 3, 2); ctx.fill();
    }
    // olhos arredondados
    ctx.fillStyle = '#000';
    rr(ctx, f > 0 ? 1 : -5, -17, 3, 4, 1.5); ctx.fill();
    rr(ctx, f > 0 ? 6 : -10, -17, 3, 4, 1.5); ctx.fill();
    // óculos com reflexo
    if (M.glasses) {
      ctx.fillStyle = 'rgba(173,216,230,.35)';
      rr(ctx, f > 0 ? 0.5 : -6.5, -18, 5, 6, 2); ctx.fill();
      rr(ctx, f > 0 ? 5.5 : -10.5, -18, 5, 6, 2); ctx.fill();
      ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5;
      rr(ctx, f > 0 ? 0 : -7, -18.5, 6, 7, 2); ctx.stroke();
      rr(ctx, f > 0 ? 5 : -11, -18.5, 6, 7, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-2, -15); ctx.lineTo(2, -15); ctx.stroke();
    }
    // bigode em duas curvas
    if (M.mustache) {
      ctx.fillStyle = M.hair;
      ctx.beginPath();
      ctx.ellipse(-2.5 + f, -9.5, 3.5, 1.6, 0.15, 0, 7);
      ctx.ellipse(2.5 + f, -9.5, 3.5, 1.6, -0.15, 0, 7);
      ctx.fill();
    }
    // cavanhaque
    if (M.goatee) {
      ctx.fillStyle = M.hair;
      rr(ctx, -2 + f, -6.5, 4, 4, 2); ctx.fill();
    }
    ctx.restore();
  }

  drawHUD(ctx) {
    ctx.save();
    // barra translúcida arredondada
    ctx.fillStyle = 'rgba(26,11,46,.5)';
    rr(ctx, 10, 8, VIEW_W - 20, 38, 19); ctx.fill();
    // pílulas de estatística
    const chip = (x, txt, color) => {
      ctx.font = 'bold 15px monospace';
      const w = ctx.measureText(txt).width + 22;
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      rr(ctx, x, 13, w, 28, 14); ctx.fill();
      ctx.fillStyle = color; ctx.textAlign = 'left';
      ctx.fillText(txt, x + 11, 32);
      return x + w + 8;
    };
    let hx = 22;
    hx = chip(hx, `⭐ ${String(this.score).padStart(6, '0')}`, '#ffd166');
    hx = chip(hx, `🕺 x${this.lives}`, '#ff6b9d');
    hx = chip(hx, `👾 ${this.defeated}/${this.totalEnemies}`, '#c77dff');
    hx = chip(hx, `🍊 ${this.orangesGot}/${this.totalOranges}`, '#fb8500');
    chip(hx, this.gotMecanico ? '⚙ OK!' : '⚙ ???', this.gotMecanico ? '#ffd700' : '#999');
    chip(hx + 8, this.gotSuco ? '🥤 OK!' : '🥤 ???', this.gotSuco ? '#fb8500' : '#999');
    ctx.restore();
  }

  drawPanel(ctx, title, lines, color) {
    const pw = 720, ph = 430, px = VIEW_W / 2 - pw / 2, py = 66;
    ctx.save();
    // painel com gradiente, brilho e borda dupla
    ctx.shadowColor = color; ctx.shadowBlur = 28;
    const g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, 'rgba(45,18,80,.96)');
    g.addColorStop(1, 'rgba(18,7,38,.96)');
    ctx.fillStyle = g;
    rr(ctx, px, py, pw, ph, 26); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    rr(ctx, px, py, pw, ph, 26); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
    rr(ctx, px + 8, py + 8, pw - 16, ph - 16, 20); ctx.stroke();
    // título pulsando com gradiente
    const pulse = 1 + Math.sin(this.time * 3) * 0.03;
    ctx.save();
    ctx.translate(VIEW_W / 2, py + 54);
    ctx.scale(pulse, pulse);
    const tg = ctx.createLinearGradient(0, -24, 0, 8);
    tg.addColorStop(0, '#fff'); tg.addColorStop(1, color);
    ctx.fillStyle = tg;
    ctx.font = 'bold 30px monospace'; ctx.textAlign = 'center';
    ctx.fillText(title, 0, 0);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '17px monospace'; ctx.textAlign = 'center';
    lines.forEach((l, i) => ctx.fillText(l, VIEW_W / 2, py + 104 + i * 27));
    ctx.restore();
  }

  drawIntro(ctx) {
    this.drawPanel(ctx, '🕺 SUPER MESKITA 🕺', [
      'A malemolência sagrada',
      '',
      'OBJETIVO DO JOGO:',
      'NÃO DEIXE SOBRA NADA PARA O BETA! 🚫🅱️',
      'Derrote betas, peixes peta, β, beterrabas',
      'e betacarotenos — e recolha cada fatia!',
      '',
      'No fim da jornada aguardam o',
      'MECÂNICO MÁGICO ⚙ e o',
      'COPO DE SUCO DE LARANJA DELÍCIA 🥤',
      '',
      'Espaço/W/↑ fecha os popups de inimigo novo',
      '',
      Math.floor(this.introTimer * 2) % 2 ? 'PRESSIONE ESPAÇO PARA DANÇAR' : '',
    ], '#ffd166');
    // Meskita dançando preview do malemolente
    const p = this.player;
    this.drawPlayer(ctx, p.x - VIEW_W / 2 + p.w / 2, true);
  }

  drawWin(ctx) {
    const lines = [
      'Você achou o MECÂNICO MÁGICO ⚙',
      'e o COPO DE SUCO DE LARANJA DELÍCIA 🥤',
      '',
      `Betas derrotados: ${this.defeated}/${this.totalEnemies}`,
      `Laranjas: ${this.orangesGot}/${this.totalOranges}`,
      this.defeated === this.totalEnemies && this.orangesGot === this.totalOranges
        ? 'NÃO SOUBRA NADA PARA O BETA! Bônus perfeito! 👑'
        : 'Mas o beta ficou com umas sobras... 👀',
      '',
      `PONTUAÇÃO FINAL: ${this.score}`,
      'PRESSIONE R PARA JOGAR DE NOVO',
    ];
    this.drawPanel(ctx, '🎉 VITÓRIA SAGRADA! 🎉', lines, '#80ed99');
  }

  drawGameOver(ctx) {
    this.drawPanel(ctx, '💀 FIM DE JOGO 💀', [
      'O beta comeu todas as sobras e venceu... 🅱️',
      '',
      `Pontuação: ${this.score}`,
      `Betas derrotados: ${this.defeated}/${this.totalEnemies}`,
      '',
      'PRESSIONE R PARA TENTAR DE NOVO',
    ], '#ff6b6b');
  }
}

/* ---------- Loop no navegador --------------------------------- */
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const game = new MeskitaGame({ ctx });

  const keymap = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
    KeyR: 'restart', Enter: 'jump',
  };
  window.addEventListener('keydown', e => {
    Sound.init(); // áudio só depois de interação do usuário
    const k = keymap[e.code];
    if (k) { game.keys[k] = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', e => {
    const k = keymap[e.code];
    if (k) { game.keys[k] = false; e.preventDefault(); }
  });

  // parâmetros de URL p/ debug/screenshot: ?skipintro=1&x=120&t=2
  const q = new URLSearchParams(location.search);
  if (q.has('skipintro')) game.state = 'play';
  if (q.has('x')) { game.player.x = parseFloat(q.get('x')) * TILE; game.player.y = 10 * TILE; game.camX = Math.max(0, game.player.x - VIEW_W * 0.38); }
  if (q.has('t')) game.introTimer = parseFloat(q.get('t'));

  let last = performance.now();
  function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    game.update(dt);
    // toca os sons dos eventos gerados neste frame
    for (const ev of game.events) Sound.play(ev.type);
    game.events.length = 0;
    game.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------- Export p/ testes ---------------------------------- */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MeskitaGame, Enemy, Item, buildLevel, T, TILE, VIEW_W, VIEW_H };
}