export const OPENING_ORDER = ['ogata', 'nakata', 'yamaguchi', 'usukura', 'kinpara', 'naoto', 'sugai', 'kazuma', 'matsumura'];
export const CUT_MS = 3000;
// AI で作った動画(Kling 4 → 12コマ・3秒に加工)があるキャラ。無い人・読めないときは絵のまま(2026-12-24)
const VIDEOS = new Set(['ogata']);
export const cutVideo = id => (VIDEOS.has(id) ? `assets/video/opening/${id}.mp4` : null);

export function nextCut(order, loaded, from) {
  for (let n = 1; n <= order.length; n++) {
    const i = (from + n) % order.length;
    if (loaded.has(order[i])) return i;
  }
  return -1;
}

export function createBootFlow({ onOpen, onStart }) {
  let phase = 'title';
  return {
    phase: () => phase,
    tap() {
      if (phase === 'title') {
        phase = 'opening';
        onOpen();
      } else if (phase === 'opening') {
        phase = 'done';
        onStart();
      }
    },
  };
}

// 動画は外す前に止めて中身を外す(外したあとも読み込み・再生が続かないように。fx/ssr-show.js と同じ)
function releaseVideos(root) {
  for (const video of root.querySelectorAll('video')) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

export function mountOpening(root, { order, cutMs, img = id => `assets/chars/${id}-sr.jpg` }) {
  const loaded = new Set();
  const images = new Map();
  let current = -1, timer;
  function showNext() {
    current = nextCut(order, loaded, current);
    if (current < 0) return;
    const id = order[current];
    const cut = document.createElement('div');
    cut.className = 'op-cut';
    cut.dataset.name = id.toUpperCase();
    const still = images.get(id).cloneNode();
    const src = cutVideo(id);
    if (src) {
      const video = document.createElement('video');
      Object.assign(video, { muted: true, playsInline: true, autoplay: true, poster: still.src, src });
      video.setAttribute('playsinline', '');
      video.onerror = () => video.replaceWith(still);
      cut.append(video);
    } else cut.append(still);
    const band = document.createElement('div');
    band.className = 'op-band';
    releaseVideos(root);
    root.replaceChildren(cut, band);
    timer = setTimeout(showNext, cutMs);
  }
  root.style.setProperty('--cut-ms', cutMs + 'ms');
  for (const id of order) {
    const image = new Image();
    images.set(id, image);
    image.alt = '';
    image.onload = () => {
      loaded.add(id);
      if (current === -1) showNext();
    };
    image.src = img(id);
  }
  return {
    stop() {
      clearTimeout(timer);
      for (const image of images.values()) image.onload = null;
      releaseVideos(root);
      root.replaceChildren();
    },
  };
}
