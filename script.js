  // =========================================================================
  // CONFIG — tune the feel of the piece from one place
  // =========================================================================
  const CONFIG = {
    particleCount: 3000,
    sphereRadius: 3.2,
    radiusJitter: 0.16,
    particleSize: 0.075,
    cameraZ: 10,
    fov: 58,

    posRangeX: 4.6,
    posRangeY: 3.0,
    smoothPos: 0.12,
    smoothScale: 0.12,
    smoothColor: 0.06,

    rotSensitivityY: 5.5,
    rotSensitivityX: 3.5,
    rotClampX: 0.85,
    idleRotSpeed: 0.05, // rad/sec

    scaleMin: 0.42,
    scaleMax: 2.25,
    handSpreadMin: 0.14,
    handSpreadMax: 0.85,

    pinchStartThresh: 0.55,
    pinchReleaseThresh: 0.80,
    chargeDurationMs: 1100,
    chargeSquash: 0.14,
    minExplosionForce: 0.28,

    explosionTotalMs: 1900,
    explosionOutFrac: 0.22,
    explosionMagMin: 4.5,
    explosionMagMax: 12.5,

    fingerHoldFrames: 5,
    ringTicks: 32,

    colors: [0x4361ee, 0x3a86ff, 0x2ec4b6, 0xffd166, 0xff6b35, 0xef476f]
  };

  // =========================================================================
  // UTIL
  // =========================================================================
  const $ = (sel) => document.querySelector(sel);
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const lerp = (a,b,t) => a + (b-a)*t;
  function mapRange(v, inMin, inMax, outMin, outMax){
    const t = clamp((v-inMin)/(inMax-inMin), 0, 1);
    return outMin + t*(outMax-outMin);
  }
  const mirrorX = (p) => 1 - p.x;
  const easeOutCubic = (x) => 1 - Math.pow(1-x, 3);
  const easeInOutCubic = (x) => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x+2, 3)/2;

  // =========================================================================
  // THREE.JS SCENE
  // =========================================================================
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth/window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, CONFIG.cameraZ);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth/window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function makeDotTexture(){
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return new THREE.CanvasTexture(c);
  }

  function fibonacciSphere(n){
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for(let i=0; i<n; i++){
      const y = 1 - (i/(n-1))*2;
      const r = Math.sqrt(Math.max(0, 1 - y*y));
      const theta = golden * i;
      pts.push([Math.cos(theta)*r, y, Math.sin(theta)*r]);
    }
    return pts;
  }

  const N = CONFIG.particleCount;
  const basePos   = new Float32Array(N*3);
  const curPos    = new Float32Array(N*3);
  const colorArr  = new Float32Array(N*3);
  const colorVar  = new Float32Array(N);
  const explodeDir = new Float32Array(N*3);
  const explodeMag = new Float32Array(N);

  {
    const sph = fibonacciSphere(N);
    for(let i=0; i<N; i++){
      const jitter = 1 + (Math.random()*2-1) * CONFIG.radiusJitter;
      const r = CONFIG.sphereRadius * jitter;
      const [x,y,z] = sph[i];
      basePos[i*3] = x*r; basePos[i*3+1] = y*r; basePos[i*3+2] = z*r;
      curPos[i*3] = basePos[i*3]; curPos[i*3+1] = basePos[i*3+1]; curPos[i*3+2] = basePos[i*3+2];
      colorVar[i] = 0.65 + Math.random()*0.55;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(curPos, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));

  const material = new THREE.PointsMaterial({
    size: CONFIG.particleSize,
    map: makeDotTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });

  const points = new THREE.Points(geometry, material);
  const sphereGroup = new THREE.Group();
  sphereGroup.add(points);
  scene.add(sphereGroup);

  const currentColor = new THREE.Color(CONFIG.colors[0]);
  const targetColor = new THREE.Color(CONFIG.colors[0]);
  let flash = 0;

  function updateColors(){
    currentColor.lerp(targetColor, CONFIG.smoothColor);
    const boost = 1 + flash*0.9;
    for(let i=0; i<N; i++){
      const v = colorVar[i]*boost;
      colorArr[i*3]   = Math.min(1, currentColor.r*v);
      colorArr[i*3+1] = Math.min(1, currentColor.g*v);
      colorArr[i*3+2] = Math.min(1, currentColor.b*v);
    }
    geometry.attributes.color.needsUpdate = true;
  }

  // ---- explosion ----
  let explActive = false, explStart = 0, explForce = 1;

  function triggerExplosion(force){
    explForce = clamp(force, CONFIG.minExplosionForce, 1);
    for(let i=0; i<N; i++){
      const u = Math.random()*2-1, th = Math.random()*Math.PI*2, rr = Math.sqrt(1-u*u);
      explodeDir[i*3]   = Math.cos(th)*rr;
      explodeDir[i*3+1] = Math.sin(th)*rr;
      explodeDir[i*3+2] = u;
      explodeMag[i] = lerp(CONFIG.explosionMagMin, CONFIG.explosionMagMax, Math.random());
    }
    explActive = true;
    explStart = performance.now();
    flash = 1;
  }

  function explosionEnvelope(u){
    const f = CONFIG.explosionOutFrac;
    if(u < f) return easeOutCubic(u/f);
    return 1 - easeInOutCubic((u-f)/(1-f));
  }

  function updateExplosion(){
    if(!explActive) return;
    const u = (performance.now() - explStart) / CONFIG.explosionTotalMs;
    if(u >= 1){
      for(let i=0; i<N; i++){
        curPos[i*3] = basePos[i*3]; curPos[i*3+1] = basePos[i*3+1]; curPos[i*3+2] = basePos[i*3+2];
      }
      geometry.attributes.position.needsUpdate = true;
      explActive = false;
      return;
    }
    const env = explosionEnvelope(clamp(u,0,1)) * explForce;
    for(let i=0; i<N; i++){
      curPos[i*3]   = basePos[i*3]   + explodeDir[i*3]   * explodeMag[i] * env;
      curPos[i*3+1] = basePos[i*3+1] + explodeDir[i*3+1] * explodeMag[i] * env;
      curPos[i*3+2] = basePos[i*3+2] + explodeDir[i*3+2] * explodeMag[i] * env;
    }
    geometry.attributes.position.needsUpdate = true;
  }

  // =========================================================================
  // CHARGE-RING INSTRUMENT (signature UI element — radial tick gauge)
  // =========================================================================
  const RING = { ticks: CONFIG.ringTicks, cx: 44, cy: 44, rInner: 30, rOuter: 40 };
  const chargeRingEl = $('#chargeRing');
  const ringSvg = chargeRingEl.querySelector('svg');
  const tickEls = [];
  for(let i=0; i<RING.ticks; i++){
    const angle = (i/RING.ticks) * Math.PI*2 - Math.PI/2;
    const x1 = RING.cx + Math.cos(angle)*RING.rInner;
    const y1 = RING.cy + Math.sin(angle)*RING.rInner;
    const x2 = RING.cx + Math.cos(angle)*RING.rOuter;
    const y2 = RING.cy + Math.sin(angle)*RING.rOuter;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.setAttribute('class', 'tick');
    ringSvg.appendChild(line);
    tickEls.push(line);
  }

  function updateChargeRing(midNX, midNY, level){
    chargeRingEl.style.left = (midNX*window.innerWidth) + 'px';
    chargeRingEl.style.top = (midNY*window.innerHeight) + 'px';
    chargeRingEl.classList.add('visible');
    const lit = Math.round(level*RING.ticks);
    for(let i=0; i<RING.ticks; i++){
      tickEls[i].style.opacity = i < lit ? '1' : '0.16';
    }
  }
  function hideChargeRing(){ chargeRingEl.classList.remove('visible'); }

  // =========================================================================
  // HAND TRACKING STATE
  // =========================================================================
  const video = $('#webcam');
  let handLandmarker = null;
  let trackingActive = false;
  let latestResults = null;
  let lastVideoTime = -1;

  const targetPosition = new THREE.Vector3(0, 0, 0);
  let targetScale = 1;
  let currentScale = 1;

  let smoothHandNX = 0.5, smoothHandNY = 0.5;
  let prevSmoothNX = 0.5, prevSmoothNY = 0.5;
  let haveSmoothed = false;

  let pinchState = 'idle'; // 'idle' | 'charging'
  let chargeLevel = 0;
  let chargeStart = 0;

  let fingerHistory = [];
  let stableFingerCount = 0;

  function palmCenter(lm){ return { x:(lm[0].x+lm[9].x)/2, y:(lm[0].y+lm[9].y)/2 }; }
  function handSize(lm){ return Math.hypot(lm[0].x-lm[9].x, lm[0].y-lm[9].y) || 0.001; }

  function countFingers(lm){
    let c = 0;
    const wrist = lm[0];
    if (Math.hypot(lm[4].x-wrist.x, lm[4].y-wrist.y) > Math.hypot(lm[3].x-wrist.x, lm[3].y-wrist.y) * 1.05) c++;
    const pairs = [[8,6],[12,10],[16,14],[20,18]];
    for(const [tip,pip] of pairs){
      const dTip = Math.hypot(lm[tip].x-wrist.x, lm[tip].y-wrist.y);
      const dPip = Math.hypot(lm[pip].x-wrist.x, lm[pip].y-wrist.y);
      if(dTip > dPip*1.08) c++;
    }
    return c;
  }

  function updatePinch(pinchDistNorm, lm){
    if(pinchDistNorm == null){
      if(pinchState === 'charging'){
        triggerExplosion(Math.max(CONFIG.minExplosionForce, chargeLevel));
        pinchState = 'idle'; chargeLevel = 0;
        hideChargeRing();
      }
      return;
    }
    const isPinching = pinchState === 'charging'
      ? (pinchDistNorm < CONFIG.pinchReleaseThresh)
      : (pinchDistNorm < CONFIG.pinchStartThresh);

    if(isPinching){
      if(pinchState === 'idle'){ pinchState = 'charging'; chargeStart = performance.now(); }
      chargeLevel = clamp((performance.now()-chargeStart)/CONFIG.chargeDurationMs, 0, 1);
      const midNX = mirrorX({ x:(lm[4].x+lm[8].x)/2 });
      const midNY = (lm[4].y+lm[8].y)/2;
      updateChargeRing(midNX, midNY, chargeLevel);
    } else if(pinchState === 'charging'){
      triggerExplosion(Math.max(CONFIG.minExplosionForce, chargeLevel));
      pinchState = 'idle'; chargeLevel = 0;
      hideChargeRing();
    }
  }

  function updateGesture(){
    const hands = (latestResults && latestResults.landmarks) ? latestResults.landmarks : [];
    const n = hands.length;

    $('#status').textContent = n === 0
      ? '— · —'
      : (n + (n>1?' hands':' hand') + ' · ' + stableFingerCount + ' fingers');

    if(n === 2){
      const c1 = palmCenter(hands[0]);
      const c2 = palmCenter(hands[1]);
      const d = Math.hypot(c1.x-c2.x, c1.y-c2.y);
      targetScale = mapRange(d, CONFIG.handSpreadMin, CONFIG.handSpreadMax, CONFIG.scaleMin, CONFIG.scaleMax);

      const midNX = mirrorX({ x:(c1.x+c2.x)/2 });
      const midNY = (c1.y+c2.y)/2;
      targetPosition.set((midNX-0.5)*CONFIG.posRangeX*2, (0.5-midNY)*CONFIG.posRangeY*2, 0);

      haveSmoothed = false;
      updatePinch(null);
    } else if(n === 1){
      const lm = hands[0];
      const pc = palmCenter(lm);
      const nx = mirrorX(pc), ny = pc.y;
      targetPosition.set((nx-0.5)*CONFIG.posRangeX*2, (0.5-ny)*CONFIG.posRangeY*2, 0);

      if(!haveSmoothed){ smoothHandNX = nx; smoothHandNY = ny; haveSmoothed = true; }
      prevSmoothNX = smoothHandNX; prevSmoothNY = smoothHandNY;
      smoothHandNX = lerp(smoothHandNX, nx, 0.35);
      smoothHandNY = lerp(smoothHandNY, ny, 0.35);
      const dX = smoothHandNX - prevSmoothNX;
      const dY = smoothHandNY - prevSmoothNY;
      sphereGroup.rotation.y += dX * CONFIG.rotSensitivityY;
      sphereGroup.rotation.x = clamp(sphereGroup.rotation.x - dY*CONFIG.rotSensitivityX, -CONFIG.rotClampX, CONFIG.rotClampX);

      const hs = handSize(lm);
      const pd = Math.hypot(lm[4].x-lm[8].x, lm[4].y-lm[8].y) / hs;
      updatePinch(pd, lm);
    } else {
      targetPosition.set(0, 0, 0);
      haveSmoothed = false;
      updatePinch(null);
    }

    if(n >= 1){
      const c = countFingers(hands[0]);
      fingerHistory.push(c);
      if(fingerHistory.length > CONFIG.fingerHoldFrames) fingerHistory.shift();
      if(fingerHistory.length === CONFIG.fingerHoldFrames && fingerHistory.every(v => v === fingerHistory[0])){
        stableFingerCount = fingerHistory[0];
      }
    } else {
      fingerHistory.length = 0;
    }
    const idx = clamp(stableFingerCount, 0, CONFIG.colors.length-1);
    targetColor.setHex(CONFIG.colors[idx]);
  }

  // =========================================================================
  // RENDER LOOP (runs immediately; hand data layers in once tracking starts)
  // =========================================================================
  const clock = new THREE.Clock();

  function animate(){
    requestAnimationFrame(animate);
    const dt = clock.getDelta();

    if(trackingActive && handLandmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime){
      lastVideoTime = video.currentTime;
      latestResults = handLandmarker.detectForVideo(video, performance.now());
    }

    updateGesture();

    sphereGroup.rotation.y += CONFIG.idleRotSpeed * dt;

    sphereGroup.position.lerp(targetPosition, CONFIG.smoothPos);
    const squash = pinchState === 'charging' ? 1 - CONFIG.chargeSquash*chargeLevel : 1;
    currentScale = lerp(currentScale, targetScale*squash, CONFIG.smoothScale);
    sphereGroup.scale.setScalar(currentScale);

    updateExplosion();
    flash = lerp(flash, 0, 0.06);
    updateColors();

    renderer.render(scene, camera);
  }
  animate();

  // =========================================================================
  // UI WIRING
  // =========================================================================
  const bgToggle = $('#bgToggle');
  let bgVisible = false;
  bgToggle.addEventListener('click', () => {
    bgVisible = !bgVisible;
    video.classList.toggle('visible', bgVisible);
    $('#scrim').classList.toggle('visible', bgVisible);
    bgToggle.classList.toggle('active', bgVisible);
    bgToggle.setAttribute('aria-pressed', String(bgVisible));
  });

  const startBtn = $('#startBtn');
  const startOverlay = $('#startOverlay');
  const errorMsg = $('#errorMsg');
  const hint = $('#hint');

  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    startBtn.textContent = 'Loading…';
    errorMsg.classList.remove('visible');
    try {
      await initHandTracking();
      startOverlay.classList.add('hidden');
      setTimeout(() => hint.classList.add('faded'), 7000);
    } catch(err){
      console.error(err);
      errorMsg.textContent = 'Camera or model failed to start: ' + (err && err.message ? err.message : String(err)) + ' — check permissions and your connection, then try again.';
      errorMsg.classList.add('visible');
      startBtn.disabled = false;
      startBtn.textContent = 'Try again';
    }
  });

  async function initHandTracking(){
    const { HandLandmarker, FilesetResolver } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs');
    const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm');

    const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
    try {
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2
      });
    } catch(e){
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2
      });
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width:{ ideal:640 }, height:{ ideal:480 }, facingMode:'user' },
      audio: false
    });
    video.srcObject = stream;
    await new Promise((resolve) => {
      video.onloadedmetadata = () => { video.play(); resolve(); };
    });

    trackingActive = true;
  }
  