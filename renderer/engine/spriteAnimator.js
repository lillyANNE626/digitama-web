// Animador de sprites basado en FRAME_MAP (rects de píxeles), sin dependencias.
(function () {
  const DEFAULT_FPS = { idle: 6, blink: 10, celebrate: 12, walk: 9, eat: 5, sleep: 3, play: 5, pet: 5 };

  function resolveFrames(speciesMap, name) {
    if (name === 'walk') {
      const A = speciesMap.walkA || [];
      const B = speciesMap.walkB || [];
      const merged = [];
      const m = Math.max(A.length, B.length);
      for (let i = 0; i < m; i++) {
        if (A[i]) merged.push(A[i]);
        if (B[i]) merged.push(B[i]);
      }
      if (merged.length) return merged;
    }
    // Animación que la especie no tiene: usa idle para no quedar invisible.
    const frames = speciesMap[name];
    return frames && frames.length ? frames : (speciesMap.idle || []);
  }

  // Escala entera para que la animación de referencia mida ~targetH px de alto.
  function spriteScale(speciesMap, animName, targetH) {
    const maxH = Math.max(1, ...resolveFrames(speciesMap, animName).map((f) => f.h));
    return Math.max(1, Math.floor(targetH / maxH));
  }

  function createAnimator(speciesMap, initialAnim) {
    let name = null;
    let frames = [];
    let frameIndex = 0;
    let elapsed = 0;
    let lastTime = null;
    let fps = 8;
    let onComplete = null;
    let loopsLeft = 0;

    function play(nextName, opts) {
      opts = opts || {};
      if (name === nextName) return;
      name = nextName;
      frames = resolveFrames(speciesMap, nextName);
      frameIndex = 0;
      elapsed = 0;
      lastTime = null;
      fps = fpsFor(speciesMap, nextName);
      // once: se reproduce `times` veces (1 por defecto) y llama onDone.
      onComplete = opts.once ? (opts.onDone || (() => {})) : null;
      loopsLeft = opts.once ? Math.max(1, opts.times || 1) : 0;
    }

    function update(now) {
      if (!frames.length) return;
      if (lastTime == null) lastTime = now;
      elapsed += now - lastTime;
      lastTime = now;
      const frameDuration = 1000 / fps;
      while (elapsed >= frameDuration) {
        elapsed -= frameDuration;
        frameIndex++;
        if (frameIndex >= frames.length) {
          if (onComplete && --loopsLeft > 0) { frameIndex = 0; continue; }
          if (onComplete) {
            frameIndex = frames.length - 1;
            const done = onComplete;
            onComplete = null;
            done();
            break;
          }
          frameIndex = 0;
        }
      }
    }

    function currentRect() {
      return frames[frameIndex] || null;
    }

    play(initialAnim || 'idle');

    function has(animName) {
      const frames = speciesMap[animName];
      return Array.isArray(frames) && frames.length > 0;
    }

    return { play, update, currentRect, has, get currentName() { return name; } };
  }

  // Carga sheet + frames de una especie; si no tiene sprite propio usa el de respaldo.
  // FRAME_MAP[especie].sheet: hoja compartida, relativa a assets/sprites (ej. los huevos);
  // sin él, assets/sprites/digimon/<especie>/sheet.png.
  const FALLBACK_SPECIES = 'tsunomon';
  async function loadSpeciesSprite(species) {
    const url = (sp) => {
      const shared = window.FRAME_MAP[sp] && window.FRAME_MAP[sp].sheet;
      return new URL(`../assets/sprites/${shared || `digimon/${sp}/sheet.png`}`, window.location.href).href;
    };
    if (window.FRAME_MAP[species]) {
      try { return { sheet: await window.loadImage(url(species)), frames: window.FRAME_MAP[species] }; } catch {}
    }
    return { sheet: await window.loadImage(url(FALLBACK_SPECIES)), frames: window.FRAME_MAP[FALLBACK_SPECIES] };
  }

  // (v1.12) fps de una animación de esta especie, como la reproduce el animador (FRAME_MAP.fps, o el
  // valor por defecto). core/sharedActions.js lo usa para que las dos pantallas calculen igual.
  function fpsFor(speciesMap, name) {
    return (speciesMap && speciesMap.fps && speciesMap.fps[name]) || DEFAULT_FPS[name] || 8;
  }

  window.createAnimator = createAnimator;
  window.SpriteTiming = { DEFAULT_FPS, resolveFrames, fpsFor };
  window.loadSpeciesSprite = loadSpeciesSprite;
  window.spriteScale = spriteScale;
})();
