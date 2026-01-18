/**
 * ブロックくずし (Breakout Clone)
 * HTML5 Canvas + Vanilla JavaScript
 */

// ============================================================
// 調整用パラメータ（ゲームバランス調整用）
// ============================================================
const CONFIG = {
  // キャンバス基準サイズ（この比率を維持してリサイズ）
  BASE_WIDTH: 800,
  BASE_HEIGHT: 600,

  // パドル設定
  PADDLE_WIDTH_RATIO: 0.125,    // キャンバス幅に対する比率
  PADDLE_HEIGHT: 15,
  PADDLE_SPEED: 600,            // px/秒（基準サイズ時）
  PADDLE_MARGIN_BOTTOM: 30,     // 画面下端からの距離

  // ボール設定
  BALL_RADIUS: 8,
  BASE_SPEED: 400,              // 初期速度 px/秒（基準サイズ時）
  MAX_SPEED_MULTIPLIER: 2.0,    // 最大速度倍率
  RAMP_SECONDS: 90,             // この秒数で最大速度に到達

  // パドル反射角度（ラジアン）
  MIN_BOUNCE_ANGLE: Math.PI / 12,   // 15度（水平に近すぎ防止）
  MAX_BOUNCE_ANGLE: Math.PI * 5/12, // 75度（垂直に近すぎ防止）

  // ブロック設定
  BLOCK_ROWS: 6,
  BLOCK_COLS: 10,
  BLOCK_HEIGHT: 20,
  BLOCK_PADDING: 4,
  BLOCK_TOP_MARGIN: 60,
  BLOCK_SIDE_MARGIN: 20,

  // スコア設定（行ごとの得点：上段ほど高得点）
  SCORE_BY_ROW: [50, 40, 30, 20, 15, 10],

  // ライフ設定（0 = ライフ制なし、1以上 = ライフ制）
  INITIAL_LIVES: 3,

  // 色設定
  COLORS: {
    background: '#16213e',
    paddle: '#e94560',
    ball: '#ffffff',
    blockRows: ['#ff6b6b', '#feca57', '#48dbfb', '#1dd1a1', '#5f27cd', '#ff9ff3'],
    text: '#ffffff',
    overlay: 'rgba(0, 0, 0, 0.7)'
  }
};

// ============================================================
// ゲーム状態
// ============================================================
const GameState = {
  READY: 'ready',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'gameover',
  CLEAR: 'clear'
};

// ============================================================
// ユーティリティ関数
// ============================================================
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// ============================================================
// ゲームクラス
// ============================================================
class BreakoutGame {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');

    // スケール係数（リサイズ時に更新）
    this.scale = 1;

    // ゲーム状態
    this.state = GameState.READY;
    this.score = 0;
    this.lives = CONFIG.INITIAL_LIVES;

    // 時間管理
    this.lastTime = 0;
    this.elapsedGameTime = 0;  // ゲームプレイ中の経過時間（ポーズ中は加算しない）

    // 入力状態
    this.keys = { left: false, right: false };
    this.mouseX = null;

    // ゲームオブジェクト初期化
    this.paddle = null;
    this.ball = null;
    this.blocks = [];

    // イベントリスナー設定
    this.setupEventListeners();

    // 初期化
    this.resize();
    this.resetGame();

    // ゲームループ開始
    requestAnimationFrame((time) => this.gameLoop(time));
  }

  // キャンバスリサイズ処理
  resize() {
    const container = this.canvas.parentElement;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // アスペクト比を維持してフィット
    const aspectRatio = CONFIG.BASE_WIDTH / CONFIG.BASE_HEIGHT;
    let width = containerWidth;
    let height = containerWidth / aspectRatio;

    if (height > containerHeight) {
      height = containerHeight;
      width = containerHeight * aspectRatio;
    }

    // マージンを考慮
    width = Math.min(width, containerWidth - 20);
    height = Math.min(height, containerHeight - 20);

    this.canvas.width = width;
    this.canvas.height = height;
    this.scale = width / CONFIG.BASE_WIDTH;

    // パドル位置を再計算（リサイズ時に画面外に出ないように）
    if (this.paddle) {
      this.paddle.width = this.getScaled(CONFIG.BASE_WIDTH * CONFIG.PADDLE_WIDTH_RATIO);
      this.paddle.x = clamp(this.paddle.x, 0, this.canvas.width - this.paddle.width);
      this.paddle.y = this.canvas.height - this.getScaled(CONFIG.PADDLE_MARGIN_BOTTOM) - this.getScaled(CONFIG.PADDLE_HEIGHT);
    }

    // ブロック位置を再計算
    this.recalculateBlockPositions();
  }

  // スケール適用
  getScaled(value) {
    return value * this.scale;
  }

  // イベントリスナー設定
  setupEventListeners() {
    // リサイズ
    window.addEventListener('resize', () => this.resize());

    // キーボード入力
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('keyup', (e) => this.handleKeyUp(e));

    // マウス入力
    this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
    this.canvas.addEventListener('click', () => this.handleClick());

    // タッチ入力
    this.canvas.addEventListener('touchmove', (e) => this.handleTouchMove(e), { passive: false });
    this.canvas.addEventListener('touchstart', (e) => this.handleTouchStart(e), { passive: false });
  }

  handleKeyDown(e) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.left = true;
      e.preventDefault();
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.right = true;
      e.preventDefault();
    }
    if (e.code === 'Space') {
      this.handleSpacePress();
      e.preventDefault();
    }
  }

  handleKeyUp(e) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.left = false;
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.right = false;
    }
  }

  handleMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - rect.left;
  }

  handleTouchMove(e) {
    e.preventDefault();
    if (e.touches.length > 0) {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.touches[0].clientX - rect.left;
    }
  }

  handleTouchStart(e) {
    e.preventDefault();
    if (e.touches.length > 0) {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.touches[0].clientX - rect.left;
    }
    this.handleSpacePress();
  }

  handleClick() {
    this.handleSpacePress();
  }

  handleSpacePress() {
    switch (this.state) {
      case GameState.READY:
        this.startGame();
        break;
      case GameState.PLAYING:
        this.state = GameState.PAUSED;
        break;
      case GameState.PAUSED:
        this.state = GameState.PLAYING;
        break;
      case GameState.GAME_OVER:
      case GameState.CLEAR:
        this.resetGame();
        break;
    }
  }

  // ゲーム開始
  startGame() {
    this.state = GameState.PLAYING;
    // ボールを斜め上方向に発射
    const angle = -Math.PI / 4 + (Math.random() - 0.5) * (Math.PI / 6);
    this.ball.dx = Math.cos(angle);
    this.ball.dy = Math.sin(angle);
    this.normalizeVelocity();
  }

  // ゲームリセット
  resetGame() {
    this.state = GameState.READY;
    this.score = 0;
    this.lives = CONFIG.INITIAL_LIVES;
    this.elapsedGameTime = 0;

    // パドル初期化
    const paddleWidth = this.getScaled(CONFIG.BASE_WIDTH * CONFIG.PADDLE_WIDTH_RATIO);
    const paddleHeight = this.getScaled(CONFIG.PADDLE_HEIGHT);
    this.paddle = {
      x: (this.canvas.width - paddleWidth) / 2,
      y: this.canvas.height - this.getScaled(CONFIG.PADDLE_MARGIN_BOTTOM) - paddleHeight,
      width: paddleWidth,
      height: paddleHeight
    };

    // ボール初期化（パドル上に配置）
    this.resetBall();

    // ブロック初期化
    this.initBlocks();
  }

  // ボールをパドル上にリセット
  resetBall() {
    const ballRadius = this.getScaled(CONFIG.BALL_RADIUS);
    this.ball = {
      x: this.canvas.width / 2,
      y: this.paddle.y - ballRadius,
      radius: ballRadius,
      dx: 0,
      dy: 0
    };
  }

  // ブロック初期化
  initBlocks() {
    this.blocks = [];
    const blockWidth = (this.canvas.width - this.getScaled(CONFIG.BLOCK_SIDE_MARGIN) * 2 -
                        this.getScaled(CONFIG.BLOCK_PADDING) * (CONFIG.BLOCK_COLS - 1)) / CONFIG.BLOCK_COLS;
    const blockHeight = this.getScaled(CONFIG.BLOCK_HEIGHT);
    const padding = this.getScaled(CONFIG.BLOCK_PADDING);
    const topMargin = this.getScaled(CONFIG.BLOCK_TOP_MARGIN);
    const sideMargin = this.getScaled(CONFIG.BLOCK_SIDE_MARGIN);

    for (let row = 0; row < CONFIG.BLOCK_ROWS; row++) {
      for (let col = 0; col < CONFIG.BLOCK_COLS; col++) {
        this.blocks.push({
          x: sideMargin + col * (blockWidth + padding),
          y: topMargin + row * (blockHeight + padding),
          width: blockWidth,
          height: blockHeight,
          row: row,
          alive: true
        });
      }
    }
  }

  // ブロック位置再計算（リサイズ時）
  recalculateBlockPositions() {
    if (this.blocks.length === 0) return;

    const blockWidth = (this.canvas.width - this.getScaled(CONFIG.BLOCK_SIDE_MARGIN) * 2 -
                        this.getScaled(CONFIG.BLOCK_PADDING) * (CONFIG.BLOCK_COLS - 1)) / CONFIG.BLOCK_COLS;
    const blockHeight = this.getScaled(CONFIG.BLOCK_HEIGHT);
    const padding = this.getScaled(CONFIG.BLOCK_PADDING);
    const topMargin = this.getScaled(CONFIG.BLOCK_TOP_MARGIN);
    const sideMargin = this.getScaled(CONFIG.BLOCK_SIDE_MARGIN);

    let index = 0;
    for (let row = 0; row < CONFIG.BLOCK_ROWS; row++) {
      for (let col = 0; col < CONFIG.BLOCK_COLS; col++) {
        if (index < this.blocks.length) {
          this.blocks[index].x = sideMargin + col * (blockWidth + padding);
          this.blocks[index].y = topMargin + row * (blockHeight + padding);
          this.blocks[index].width = blockWidth;
          this.blocks[index].height = blockHeight;
          index++;
        }
      }
    }
  }

  // 速度倍率を計算
  getSpeedMultiplier() {
    const multiplier = 1.0 + this.elapsedGameTime / CONFIG.RAMP_SECONDS;
    return clamp(multiplier, 1.0, CONFIG.MAX_SPEED_MULTIPLIER);
  }

  // 現在の速度を取得
  getCurrentSpeed() {
    return this.getScaled(CONFIG.BASE_SPEED) * this.getSpeedMultiplier();
  }

  // 速度ベクトルを正規化して現在速度に合わせる
  normalizeVelocity() {
    const speed = this.getCurrentSpeed();
    const magnitude = Math.sqrt(this.ball.dx * this.ball.dx + this.ball.dy * this.ball.dy);
    if (magnitude > 0) {
      this.ball.dx = (this.ball.dx / magnitude) * speed;
      this.ball.dy = (this.ball.dy / magnitude) * speed;
    }
  }

  // ゲームループ
  gameLoop(currentTime) {
    // deltaTime計算（秒単位）
    const deltaTime = this.lastTime ? (currentTime - this.lastTime) / 1000 : 0;
    this.lastTime = currentTime;

    // 異常なdeltaTimeをクランプ（タブ非アクティブ後など）
    const clampedDelta = Math.min(deltaTime, 0.1);

    // 更新
    this.update(clampedDelta);

    // 描画
    this.render();

    // 次フレーム
    requestAnimationFrame((time) => this.gameLoop(time));
  }

  // 更新処理
  update(deltaTime) {
    if (this.state !== GameState.PLAYING) {
      // プレイ中以外でもパドルは動かせる（READY状態など）
      if (this.state === GameState.READY || this.state === GameState.PAUSED) {
        this.updatePaddle(deltaTime);
        // READY状態ではボールをパドルに追従
        if (this.state === GameState.READY) {
          this.ball.x = this.paddle.x + this.paddle.width / 2;
          this.ball.y = this.paddle.y - this.ball.radius;
        }
      }
      return;
    }

    // ゲーム経過時間を加算
    this.elapsedGameTime += deltaTime;

    // 速度を現在の経過時間に基づいて更新
    this.normalizeVelocity();

    // パドル更新
    this.updatePaddle(deltaTime);

    // ボール更新
    this.updateBall(deltaTime);

    // 衝突判定
    this.checkCollisions();

    // クリア判定
    if (this.blocks.filter(b => b.alive).length === 0) {
      this.state = GameState.CLEAR;
    }
  }

  // パドル更新
  updatePaddle(deltaTime) {
    const speed = this.getScaled(CONFIG.PADDLE_SPEED) * deltaTime;
    const isKeyboardActive = this.keys.left || this.keys.right;

    // キーボード入力
    if (this.keys.left) {
      this.paddle.x -= speed;
    }
    if (this.keys.right) {
      this.paddle.x += speed;
    }

    // マウス/タッチ入力（キーボード操作中は無効）
    if (this.mouseX !== null && !isKeyboardActive) {
      const targetX = this.mouseX - this.paddle.width / 2;
      // スムーズに追従
      const diff = targetX - this.paddle.x;
      this.paddle.x += diff * Math.min(1, deltaTime * 10);
    }

    // 画面内に収める
    this.paddle.x = clamp(this.paddle.x, 0, this.canvas.width - this.paddle.width);
  }

  // ボール更新
  updateBall(deltaTime) {
    this.ball.x += this.ball.dx * deltaTime;
    this.ball.y += this.ball.dy * deltaTime;
  }

  // 衝突判定
  checkCollisions() {
    const ball = this.ball;
    const paddle = this.paddle;

    // 左右壁との衝突
    if (ball.x - ball.radius < 0) {
      ball.x = ball.radius;
      ball.dx = Math.abs(ball.dx);
    }
    if (ball.x + ball.radius > this.canvas.width) {
      ball.x = this.canvas.width - ball.radius;
      ball.dx = -Math.abs(ball.dx);
    }

    // 天井との衝突
    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius;
      ball.dy = Math.abs(ball.dy);
    }

    // 画面下端（ミス）
    if (ball.y + ball.radius > this.canvas.height) {
      this.onMiss();
      return;
    }

    // パドルとの衝突
    if (this.checkPaddleCollision()) {
      return;
    }

    // ブロックとの衝突
    this.checkBlockCollisions();
  }

  // パドル衝突判定
  checkPaddleCollision() {
    const ball = this.ball;
    const paddle = this.paddle;

    // ボールがパドルの範囲内か
    if (ball.y + ball.radius >= paddle.y &&
        ball.y - ball.radius < paddle.y + paddle.height &&
        ball.x + ball.radius >= paddle.x &&
        ball.x - ball.radius <= paddle.x + paddle.width &&
        ball.dy > 0) {  // 下向きに移動中のみ

      // パドルのどこに当たったかで反射角度を決定
      const hitPos = (ball.x - paddle.x) / paddle.width;  // 0.0 ~ 1.0
      const normalizedHitPos = hitPos * 2 - 1;  // -1.0 ~ 1.0

      // 角度を計算（中央で真上、端で斜め）
      const maxAngle = CONFIG.MAX_BOUNCE_ANGLE;
      const minAngle = CONFIG.MIN_BOUNCE_ANGLE;
      const angleRange = maxAngle - minAngle;

      // 基準角度（-90度を0として、端に行くほど角度が開く）
      let angle = -Math.PI / 2 + normalizedHitPos * angleRange;

      // 角度制限（極端な角度を防ぐ）
      const absAngle = Math.abs(angle + Math.PI / 2);
      if (absAngle < minAngle) {
        angle = -Math.PI / 2 + Math.sign(normalizedHitPos) * minAngle;
      }
      if (absAngle > maxAngle) {
        angle = -Math.PI / 2 + Math.sign(normalizedHitPos) * maxAngle;
      }

      // 速度ベクトルを設定
      const speed = this.getCurrentSpeed();
      ball.dx = Math.cos(angle) * speed;
      ball.dy = Math.sin(angle) * speed;

      // めり込み補正
      ball.y = paddle.y - ball.radius;

      return true;
    }
    return false;
  }

  // ブロック衝突判定
  checkBlockCollisions() {
    const ball = this.ball;

    for (const block of this.blocks) {
      if (!block.alive) continue;

      // AABB衝突判定
      if (ball.x + ball.radius > block.x &&
          ball.x - ball.radius < block.x + block.width &&
          ball.y + ball.radius > block.y &&
          ball.y - ball.radius < block.y + block.height) {

        // 衝突面を判定
        const overlapLeft = (ball.x + ball.radius) - block.x;
        const overlapRight = (block.x + block.width) - (ball.x - ball.radius);
        const overlapTop = (ball.y + ball.radius) - block.y;
        const overlapBottom = (block.y + block.height) - (ball.y - ball.radius);

        const minOverlapX = Math.min(overlapLeft, overlapRight);
        const minOverlapY = Math.min(overlapTop, overlapBottom);

        // 小さい方のオーバーラップに基づいて反射
        if (minOverlapX < minOverlapY) {
          // 左右面に当たった
          ball.dx = -ball.dx;
          if (overlapLeft < overlapRight) {
            ball.x = block.x - ball.radius;
          } else {
            ball.x = block.x + block.width + ball.radius;
          }
        } else {
          // 上下面に当たった
          ball.dy = -ball.dy;
          if (overlapTop < overlapBottom) {
            ball.y = block.y - ball.radius;
          } else {
            ball.y = block.y + block.height + ball.radius;
          }
        }

        // ブロック破壊
        block.alive = false;

        // スコア加算
        const rowScore = CONFIG.SCORE_BY_ROW[block.row] || 10;
        this.score += rowScore;

        // 1フレームで1ブロックのみ破壊（連続衝突防止）
        break;
      }
    }
  }

  // ミス処理
  onMiss() {
    if (CONFIG.INITIAL_LIVES > 0) {
      this.lives--;
      if (this.lives <= 0) {
        this.state = GameState.GAME_OVER;
      } else {
        // ボールをリセットして続行
        this.resetBall();
        this.state = GameState.READY;
      }
    } else {
      // ライフ制なしの場合は即ゲームオーバー
      this.state = GameState.GAME_OVER;
    }
  }

  // 描画処理
  render() {
    const ctx = this.ctx;

    // 背景クリア
    ctx.fillStyle = CONFIG.COLORS.background;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // ブロック描画
    this.renderBlocks();

    // パドル描画
    this.renderPaddle();

    // ボール描画
    this.renderBall();

    // UI描画
    this.renderUI();

    // オーバーレイ描画（状態に応じて）
    this.renderOverlay();
  }

  renderBlocks() {
    const ctx = this.ctx;

    for (const block of this.blocks) {
      if (!block.alive) continue;

      const color = CONFIG.COLORS.blockRows[block.row % CONFIG.COLORS.blockRows.length];
      ctx.fillStyle = color;
      ctx.fillRect(block.x, block.y, block.width, block.height);

      // ブロックの縁取り
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(block.x, block.y, block.width, block.height);
    }
  }

  renderPaddle() {
    const ctx = this.ctx;
    const paddle = this.paddle;

    ctx.fillStyle = CONFIG.COLORS.paddle;
    ctx.beginPath();
    ctx.roundRect(paddle.x, paddle.y, paddle.width, paddle.height, 4);
    ctx.fill();
  }

  renderBall() {
    const ctx = this.ctx;
    const ball = this.ball;

    ctx.fillStyle = CONFIG.COLORS.ball;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  renderUI() {
    const ctx = this.ctx;
    const fontSize = Math.max(16, this.getScaled(20));

    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = `bold ${fontSize}px 'Segoe UI', sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // スコア表示
    ctx.fillText(`SCORE: ${this.score}`, 10, 10);

    // ライフ表示（ライフ制の場合）
    if (CONFIG.INITIAL_LIVES > 0) {
      ctx.textAlign = 'right';
      ctx.fillText(`LIVES: ${this.lives}`, this.canvas.width - 10, 10);
    }

    // 速度倍率表示（デバッグ用、控えめに）
    const multiplier = this.getSpeedMultiplier();
    ctx.textAlign = 'right';
    ctx.font = `${Math.max(12, this.getScaled(14))}px 'Segoe UI', sans-serif`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillText(`Speed: x${multiplier.toFixed(2)}`, this.canvas.width - 10, 35);
  }

  renderOverlay() {
    const ctx = this.ctx;
    let title = '';
    let subtitle = '';

    switch (this.state) {
      case GameState.READY:
        title = 'BREAKOUT';
        subtitle = 'Press SPACE or Click to Start';
        break;
      case GameState.PAUSED:
        title = 'PAUSED';
        subtitle = 'Press SPACE or Click to Resume';
        break;
      case GameState.GAME_OVER:
        title = 'GAME OVER';
        subtitle = `Final Score: ${this.score}\nPress SPACE or Click to Restart`;
        break;
      case GameState.CLEAR:
        title = 'CLEAR!';
        subtitle = `Final Score: ${this.score}\nPress SPACE or Click to Restart`;
        break;
      default:
        return;
    }

    // オーバーレイ背景
    ctx.fillStyle = CONFIG.COLORS.overlay;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // タイトル
    const titleSize = Math.max(32, this.getScaled(48));
    ctx.fillStyle = CONFIG.COLORS.text;
    ctx.font = `bold ${titleSize}px 'Segoe UI', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, this.canvas.width / 2, this.canvas.height / 2 - 30);

    // サブタイトル
    const subtitleSize = Math.max(16, this.getScaled(20));
    ctx.font = `${subtitleSize}px 'Segoe UI', sans-serif`;
    const lines = subtitle.split('\n');
    lines.forEach((line, index) => {
      ctx.fillText(line, this.canvas.width / 2, this.canvas.height / 2 + 20 + index * (subtitleSize + 5));
    });

    // 操作説明（READY状態のみ）
    if (this.state === GameState.READY) {
      const helpSize = Math.max(12, this.getScaled(14));
      ctx.font = `${helpSize}px 'Segoe UI', sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fillText('← → or A D or Mouse/Touch to move paddle', this.canvas.width / 2, this.canvas.height / 2 + 80);
    }
  }
}

// ============================================================
// ゲーム初期化
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  new BreakoutGame('game-canvas');
});
