// Bakgrundstråd: räknar på kamerabilderna så att skärmen aldrig hackar
importScripts("vision.js" + location.search, "engine.js" + location.search); // samma ?v= som resten av sidan
const E = new Engine();
let cv, cx;
onmessage = ({ data: { id, m, bmp, buf, w, h } }) => {
  let r = null,
    err = null;
  try {
    let img = null;
    if (bmp) {
      if (!cv || cv.width !== bmp.width || cv.height !== bmp.height) {
        cv = new OffscreenCanvas(bmp.width, bmp.height);
        cx = cv.getContext("2d", { willReadFrequently: true });
      }
      cx.drawImage(bmp, 0, 0);
      img = { data: cx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
      bmp.close();
    } else if (buf) img = { data: new Uint8ClampedArray(buf), w, h };
    r = m.t === "ping" ? "ok" : E.handle(m, img);
  } catch (e) {
    err = String((e && e.stack) || e);
  }
  postMessage({ id, r, err }, r && r.shot ? [r.shot.cur.buffer, r.shot.ref.buffer] : []);
};
