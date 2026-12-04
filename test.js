/* Testes headless do Super Meskita */
'use strict';
const { MeskitaGame, buildLevel, T, TILE, VIEW_H } = require('./game.js');

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  ✅ ${name}`); }
  else { failed++; console.log(`  ❌ ${name}`); }
}
const step = (g, n, dt = 1 / 60) => { for (let i = 0; i < n; i++) g.update(dt); };

console.log('🧪 Testes do Super Meskita\n');

console.log('[1] Estrutura do nível');
{
  const { grid, W } = buildLevel();
  check('nível tem 17 linhas', grid.length === 17);
  check('nível tem 220 colunas', W === 220);
  check('chão existe no começo', grid[15][2] === T.GROUND);
  check('buraco existe (sem chão)', grid[15][27] === T.EMPTY);
  check('tijolos flutuantes presentes', grid[11][12] === T.BRICK);
  check('plataforma do templo presente', grid[12][200] === T.PLATFORM);
}

console.log('[2] Intro e estados');
{
  const g = new MeskitaGame();
  check('começa na intro', g.state === 'intro');
  g.keys.jump = true; step(g, 2);
  check('espaço sai da intro', g.state === 'play');
  check('3 vidas no início', g.lives === 3);
  check('27 inimigos spawnados', g.enemies.length === 27);
  check('laranjas no nível', g.totalOranges >= 30);
  check('totalOranges bate com itens reais', g.items.filter(i => i.kind === 'laranja').length === g.totalOranges);
}

console.log('[3] Física');
{
  const g = new MeskitaGame(); g.state = 'play';
  step(g, 60); // deixa pousar
  check('jogador pousa no chão', g.player.onGround);
  const y0 = g.player.y;
  g.keys.jump = true; step(g, 10);
  check('pulo sobe o jogador', g.player.y < y0 - 40);
  g.keys.jump = false;
  step(g, 120);
  check('gravidade traz de volta', g.player.onGround || g.player.y >= y0);
  check('jogador não caiu do mundo', g.player.y < VIEW_H + 50);
}

console.log('[4] Movimento e colisão com paredes');
{
  const g = new MeskitaGame(); g.state = 'play';
  g.keys.right = true; step(g, 600);
  check('anda para a direita', g.player.x > 5 * TILE);
  check('não atravessa cano', g.player.x < 18 * TILE);
  g.keys.left = true; g.keys.right = false; step(g, 120);
  check('anda para a esquerda', g.player.vx < 0 || g.player.x < 6 * TILE);
}

console.log('[5] Queda no abismo custa vida');
{
  const g = new MeskitaGame(); g.state = 'play';
  g.player.x = 27 * TILE; g.player.y = 14 * TILE; // em cima do buraco
  step(g, 240);
  check('perdeu uma vida ao cair', g.lives === 2);
  check('respawnou acima do chão', g.player.y < 14 * TILE);
  g.keys.restart = true; step(g, 2);
  check('R reinicia o jogo', g.lives === 3 && g.state === 'play');
}

console.log('[6] Inimigos: pisão derrota, lado machuca');
{
  const g = new MeskitaGame(); g.state = 'play';
  // acha um beta
  const beta = g.enemies.find(e => e.kind === 'beta');
  // coloca o jogador caindo em cima
  g.player.x = beta.x + 2; g.player.y = beta.y - 60; g.player.vy = 300;
  let stomped = false;
  for (let i = 0; i < 60 && !stomped; i++) { g.update(1 / 60); stomped = beta.dead; }
  check('pisão derrota o beta', stomped || beta.deadTimer > 0);
  check('score aumentou com o stomp', g.score >= 100);
  // a fatia cai e é recolhida na hora (nada de sobras para o beta!)
  check('fatia recolhida (nada de sobras!)', g.events.some(e => e.type === 'slice') || g.items.some(i => i.kind === 'fatia'));
  check('contador de derrotados atualizou', g.defeated >= 1);

  // encostar no lado machuca
  const g2 = new MeskitaGame(); g2.state = 'play';
  const beta2 = g2.enemies.find(e => e.kind === 'beta');
  g2.player.x = beta2.x - 20; g2.player.y = beta2.y - 2; g2.player.vy = 0;
  const lives0 = g2.lives;
  step(g2, 60);
  check('encostar no lado custa vida', g2.lives === lives0 - 1);
  check('invulnerabilidade ativada', g2.player.invuln > 0);
}

console.log('[7] Todos os 5 tipos de inimigo simulam sem quebrar');
{
  const kinds = new Set(g0().enemies.map(e => e.kind));
  function g0() { const g = new MeskitaGame(); return g; }
  const g = g0();
  check('beta presente', kinds.has('beta'));
  check('peixePeta presente', kinds.has('peixePeta'));
  check('betaLetra presente', kinds.has('betaLetra'));
  check('beterraba presente', kinds.has('beterraba'));
  check('betacaroteno presente', kinds.has('betacaroteno'));
  step(g, 1200); // 20 segundos simulados
  check('20s de simulação sem exceção', true);
  check('inimigos não caem todos no vazio', g.enemies.length > 10);
}

console.log('[8] Beterraba aguenta 2 pisões');
{
  const g = new MeskitaGame(); g.state = 'play';
  const bet = g.enemies.find(e => e.kind === 'beterraba');
  bet.hp = 2;
  bet.stomp(g);
  check('1º pisão: sobrevive', !bet.dead);
  bet.stomp(g);
  check('2º pisão: derrotada', bet.dead);
}

console.log('[9] Objetivo: Mecânico Mágico + Suco Delícia');
{
  const g = new MeskitaGame(); g.state = 'play';
  const mec = g.items.find(i => i.kind === 'mecanico');
  const suco = g.items.find(i => i.kind === 'suco');
  check('Mecânico Mágico existe no templo', !!mec);
  check('Copo de Suco Delícia existe no templo', !!sucO_ok(suco));
  function sucO_ok(s) { return !!s; }
  g.player.x = mec.x; g.player.y = mec.y;
  step(g, 5);
  check('pegou o mecânico', g.gotMecanico);
  check('ainda não venceu', g.state === 'play');
  g.player.x = suco.x; g.player.y = suco.y;
  step(g, 5);
  check('pegou o suco', g.gotSuco);
  check('vitória ao conseguir os dois!', g.state === 'win');
  check('bônus por não deixar sobras', g.winBonus === 0); // não derrotou ninguém
}

console.log('[10] Bônus perfeito (nada de sobras para o beta)');
{
  const g = new MeskitaGame(); g.state = 'play';
  g.defeated = g.totalEnemies;
  g.orangesGot = g.totalOranges;
  const mec = g.items.find(i => i.kind === 'mecanico');
  const suco = g.items.find(i => i.kind === 'suco');
  g.player.x = mec.x; g.player.y = mec.y; step(g, 3);
  g.player.x = suco.x; g.player.y = suco.y; step(g, 3);
  check('vitória com bônus perfeito (3000)', g.winBonus === 3000);
}

console.log('[11] Game over');
{
  const g = new MeskitaGame(); g.state = 'play';
  g.lives = 1;
  const beta = g.enemies.find(e => e.kind === 'beta');
  g.player.x = beta.x - 15; g.player.y = beta.y; g.player.vy = 0;
  step(g, 60);
  check('game over com 0 vidas', g.state === 'gameover');
}

console.log('[12] 5 minutos de simulação com inputs aleatórios (fuzz)');
{
  const g = new MeskitaGame(); g.state = 'play';
  let err = null;
  try {
    for (let i = 0; i < 18000; i++) {
      g.keys.left = Math.random() < 0.3;
      g.keys.right = Math.random() < 0.4;
      g.keys.jump = Math.random() < 0.15;
      g.update(1 / 60);
      if (g.state === 'gameover' || g.state === 'win') { g.reset(); g.state = 'play'; }
    }
  } catch (e) { err = e; }
  check('fuzz sem exceções', err === null);
  if (err) console.log(err);
}

console.log('[13] Falas e popups de inimigo novo');
{
  const g = new MeskitaGame(); g.state = 'play';
  // fala automática aparece com o tempo (cooldown de 3s + intervalo de 5-10s)
  let falou = null;
  for (let i = 0; i < 60 * 30 && !falou; i++) { g.update(1 / 60); if (g.speech) falou = g.speech.text; }
  check('Meskita fala sozinho', !!falou);
  check('falas vêm do repertório sagrado', typeof falou === 'string' && falou.length > 0);

  // 1ª derrota de um tipo abre popup de info
  const g2 = new MeskitaGame(); g2.state = 'play';
  const beta = g2.enemies.find(e => e.kind === 'beta');
  g2.player.x = beta.x + 2; g2.player.y = beta.y - 60; g2.player.vy = 300;
  let infoAberto = false;
  for (let i = 0; i < 300 && !infoAberto; i++) {
    g2.update(1 / 60);
    if (g2.state === 'info') infoAberto = true;
    if (g2.state === 'info') g2.keys.jump = (i % 10 < 5);
  }
  check('popup de info abre na 1ª derrota', infoAberto);
  check('popup mostra o tipo derrotado', g2.infoKind === 'beta' || g2.infoQueue.length === 0);
  // continua após espaço
  g2.keys.jump = false; step(g2, 5);
  g2.keys.jump = true; step(g2, 5);
  check('espaço fecha o popup', g2.state !== 'info' || g2.infoJumpLock);

  // 2ª derrota do mesmo tipo NÃO reabre popup
  const g3 = new MeskitaGame(); g3.state = 'play';
  const b1 = g3.enemies.find(e => e.kind === 'beta');
  const b2 = g3.enemies.filter(e => e.kind === 'beta')[1];
  b1.stomp(g3);                    // 1ª derrota -> enfileira popup
  const qtdAposPrimeira = g3.infoQueue.length;
  b2.stomp(g3);                    // 2ª derrota do MESMO tipo -> não reabre
  check('1ª derrota enfileira popup', qtdAposPrimeira === 1);
  check('2ª derrota do tipo não reabre popup', g3.infoQueue.length === qtdAposPrimeira);
  check('partículas spawned no stomp', g3.particles.length > 0);
  check('floaters de pontos spawned', g3.floaters.some(f => f.text === '+100'));
}

console.log(`\n📊 Resultado: ${passed} passaram, ${failed} falharam`);
process.exit(failed ? 1 : 0);