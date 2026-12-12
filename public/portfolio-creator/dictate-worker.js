/* On-device speech to text for browsers without built-in dictation (Firefox, for example).
   Runs Whisper (base, quantised, about 77 MB, cached by the browser after the first use; tiny was 41 MB but misheard names) through Transformers.js in a worker,
   so nothing is uploaded and the page does not freeze. The library and model are fetched from public CDNs only when someone taps
   a mic in such a browser. Docs: https://huggingface.co/docs/transformers.js */
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';

env.allowLocalModels = false;
let asr = null, model = null;

const send = (m) => self.postMessage(m);
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      const want = m.english ? 'Xenova/whisper-base.en' : 'Xenova/whisper-base';
      if (!asr || model !== want) {
        model = want;
        const files = {};
        asr = await pipeline('automatic-speech-recognition', want, {
          dtype: 'q8', device: 'wasm',
          progress_callback: (p) => {
            if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); const total = v.reduce((a, x) => a + x[1], 0); send({ type: 'progress', pct: Math.round(100 * v.reduce((a, x) => a + x[0], 0) / total), mb: Math.round(total / 1e6) }); }
          }
        });
      }
      send({ type: 'ready' });
    } else if (m.type === 'transcribe') {
      const out = await asr(m.audio, { chunk_length_s: 30, stride_length_s: 5, ...(m.language ? { language: m.language, task: 'transcribe' } : {}) });
      send({ type: 'text', id: m.id, text: String(out.text || '').trim() });
    }
  } catch (err) {
    send({ type: 'error', id: m && m.id, message: String((err && err.message) || err) });
  }
};
