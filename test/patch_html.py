p='index.html'; s=open(p).read()
old_home = s[s.index('  <!-- 主頁 -->'):s.index('  <!-- 鏡頭畫面')]
new_home = '''  <!-- 主頁 -->
  <section id="screen-home" class="screen active">
    <div class="home-card home-card-wide">
      <h1>鏡頭動作遊戲樂園</h1>
      <p class="subtitle">用鏡頭追蹤你嘅手同身體，一齊玩三個遊戲！</p>
      <div class="game-menu">
        <div class="game-tile tile-orange">
          <div class="tile-icon">☝️✌️</div>
          <div class="tile-name">手指魔法大挑戰</div>
          <div class="tile-desc">舉起 1 隻或者 2 隻手指</div>
          <button id="btn-start" class="btn btn-big btn-orange">🎮 開始挑戰</button>
          <button id="btn-practice" class="btn btn-small btn-blue">🔍 自由練習</button>
        </div>
        <div class="game-tile tile-pink">
          <div class="tile-icon">🎈</div>
          <div class="tile-name">篤爆氣球</div>
          <div class="tile-desc">30 秒內用手篤爆氣球</div>
          <button id="btn-balloon" class="btn btn-big btn-pink">🎈 開始玩</button>
        </div>
        <div class="game-tile tile-green">
          <div class="tile-icon">🧍</div>
          <div class="tile-name">全身動作跟住做</div>
          <div class="tile-desc">跟住做動作，保持 1.5 秒</div>
          <button id="btn-pose" class="btn btn-big btn-green">🧍 開始玩</button>
        </div>
      </div>
      <div class="home-row">
        <button id="btn-help" class="btn btn-small btn-purple">❓ 玩法</button>
        <button id="btn-sound" class="btn btn-small btn-green">🔊 聲音：開</button>
      </div>
      <p id="load-status" class="load-status">準備緊手部追蹤…</p>
      <p class="version" id="version-label"></p>
    </div>
  </section>

'''
s = s.replace(old_home, new_home)
s = s.replace('<title>手指魔法大挑戰</title>', '<title>鏡頭動作遊戲樂園</title>')

new_screens = '''
  <!-- 篤爆氣球 -->
  <section id="screen-balloon" class="screen">
    <header class="topbar">
      <button id="btn-balloon-home" class="btn btn-small btn-purple">🏠 主頁</button>
      <div class="hud">
        <span class="pill">⏱️ <b id="balloon-time">30</b> 秒</span>
        <span class="pill">🎈 <b id="balloon-score">0</b></span>
      </div>
      <div class="mode-title">🎈 篤爆氣球</div>
    </header>
    <div class="balloon-stage" id="balloon-stage">
      <video id="video-balloon" playsinline muted autoplay></video>
      <canvas id="canvas-balloon"></canvas>
      <div class="balloon-hint" id="balloon-hint">✋ 揮動你隻手去篤爆氣球！</div>
      <div class="overlay-msg" id="balloon-msg" hidden><div id="balloon-msg-text"></div></div>
    </div>
  </section>

  <!-- 全身動作 -->
  <section id="screen-pose" class="screen">
    <header class="topbar">
      <button id="btn-pose-home" class="btn btn-small btn-purple">🏠 主頁</button>
      <div class="hud">
        <span class="pill">第 <b id="pose-round">1</b> / <span id="pose-total">8</span> 個動作</span>
        <span class="pill">⭐ <b id="pose-score">0</b></span>
      </div>
      <div class="mode-title">🧍 全身動作</div>
    </header>
    <main class="stage">
      <div class="cam-wrap" id="pose-cam-wrap">
        <video id="video-pose" playsinline muted autoplay></video>
        <canvas id="overlay-pose"></canvas>
        <div class="no-hand" id="pose-hint" hidden>🧍 請退後少少，等鏡頭影到你全身</div>
        <div class="pose-status" id="pose-status">跟住做動作！</div>
        <div class="flash" id="pose-flash" hidden></div>
      </div>
      <aside class="panel">
        <div class="panel-inner pose-panel">
          <div class="pose-label">跟住做：</div>
          <div class="pose-name" id="pose-name">雙手舉高</div>
          <canvas id="pose-guide" width="300" height="330"></canvas>
          <div class="pose-hint-text" id="pose-hint-text">雙手向上伸直，高過頭</div>
          <div class="ring-wrap">
            <svg class="ring" viewBox="0 0 120 120">
              <circle class="ring-bg" cx="60" cy="60" r="50"></circle>
              <circle class="ring-fg" id="pose-ring" cx="60" cy="60" r="50"></circle>
            </svg>
            <div class="ring-text" id="pose-ring-text">保持<br>1.5 秒</div>
          </div>
        </div>
      </aside>
    </main>
    <div class="overlay-msg" id="pose-msg" hidden><div id="pose-msg-text"></div></div>
  </section>

  <!-- 新遊戲結果 -->
  <section id="screen-result2" class="screen">
    <div class="home-card result-card">
      <h2 id="result2-title">時間到！</h2>
      <div class="stars" id="result2-stars">☆☆☆</div>
      <div class="result-score">得分：<b id="result2-score">0</b></div>
      <div class="result-detail" id="result2-detail"></div>
      <div class="home-buttons">
        <button id="btn-again2" class="btn btn-big btn-orange">🔁 再玩一次</button>
        <button id="btn-result2-home" class="btn btn-big btn-blue">🏠 回主頁</button>
      </div>
    </div>
  </section>
'''
s = s.replace('  <!-- 鏡頭錯誤 -->', new_screens + '\n  <!-- 鏡頭錯誤 -->')

old_help = s[s.index('      <ol>'):s.index('      <button id="btn-help-close"')]
new_help = '''      <h4>☝️✌️ 手指魔法大挑戰</h4>
      <ol>
        <li>撳「開始挑戰」，允許瀏覽器使用鏡頭，將一隻手放喺鏡頭前面。</li>
        <li>畫面會叫你「舉 1 隻手指」或者「舉 2 隻手指」，照住做並<b>保持大約 1 秒</b>就得分！</li>
        <li>每回合有 8 秒，一共 10 回合。「自由練習」會即時顯示你舉咗幾多隻手指。</li>
      </ol>
      <h4>🎈 篤爆氣球</h4>
      <ol>
        <li>氣球會由下面浮上去，<b>揮動你隻手</b>，用手或者手指掂到氣球就會爆！</li>
        <li>限時 30 秒，睇吓你爆到幾多個氣球。見唔到手嘅時候，都可以用手指撳氣球。</li>
      </ol>
      <h4>🧍 全身動作跟住做</h4>
      <ol>
        <li>退後少少，等鏡頭影到你全身。</li>
        <li>跟住右邊示範公仔做動作，例如雙手舉高、雙手平舉、單腳企、雙手叉腰、蹲低。</li>
        <li>做啱之後<b>保持 1.5 秒</b>，圓圈填滿就得分，然後出現下一個動作。</li>
      </ol>
'''
s = s.replace(old_help, new_help)
s = s.replace('<script src="fingers.js"><\/script>', '<script src="fingers.js"><\/script>\n<script src="poses.js"><\/script>')
s = s.replace('<script type="module" src="game.js"><\/script>', '<script type="module" src="game.js"><\/script>\n<script type="module" src="games2.js"><\/script>')
open(p,'w').write(s)
