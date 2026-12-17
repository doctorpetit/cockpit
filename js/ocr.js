// 사진 속 글자 읽기 — 폰 브라우저 안에서만(Tesseract.js 7.0.0, 사이트 안 파일). 사진은 밖으로 안 나가고 읽은 뒤 버림
// 처음 한 번 읽기 자료(한글 1.6MB + 영어 3.0MB + 엔진 약 3.9MB)를 받고, 그 뒤엔 폰에 저장돼 빠름

const BASE = new URL('../vendor/', import.meta.url).href;
let workerP = null;

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('글자 읽기 도구를 못 불러왔어요')); document.head.appendChild(s); });
}

async function worker() {
  if (!workerP) workerP = (async () => {
    if (!window.Tesseract) await loadScript(BASE + 'tesseract/tesseract.min.js');
    return window.Tesseract.createWorker(['kor', 'eng'], 1, {
      workerPath: BASE + 'tesseract/worker.min.js',
      corePath: BASE + 'tesseract/',
      langPath: BASE + 'tessdata',
      gzip: true,
    });
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}

// 흑백 두 색으로 → 글자 읽기가 잘 됨. 어두운 화면(다크 모드 말풍선)은 밝은 글자만 검게 — 회색 말풍선을 그림으로 보고 건너뛰지 않게(12-17 실제 캡처 0건)
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const scale = bmp.width > 1440 ? 1440 / bmp.width : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  const img = g.getImageData(0, 0, c.width, c.height); const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 16) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  const dark = sum / (d.length / 16) < 110;
  for (let i = 0; i < d.length; i += 4) {
    const y = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const ink = dark ? y > 128 : y < 128;
    d[i] = d[i + 1] = d[i + 2] = ink ? 0 : 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function warmUp() { worker().catch(() => {}); } // 사진 칸을 누를 때 미리 불러 둠

export async function readImage(file) {
  const canvas = await prepare(file);
  try {
    const w = await worker();
    const { data } = await w.recognize(canvas);
    if (window.COCKPIT_FAKE) window.COCKPIT_FAKE.lastOcr = data.text; // 시험 때만(가짜 캡처)
    return data.text || '';
  } finally {
    canvas.width = canvas.height = 0; // 사진 버림
  }
}
