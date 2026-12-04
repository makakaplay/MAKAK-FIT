import { createWorker, OEM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';

export async function readLabelPhoto(file: File) {
  const worker = await createWorker('rus+eng', OEM.LSTM_ONLY, {
    langPath: new URL(import.meta.env.BASE_URL + 'ocr', location.href).href,
    workerPath: new URL(workerPath, location.href).href, corePath: new URL(corePath, location.href).href, workerBlobURL: false, cacheMethod: 'none',
  });
  try { return (await worker.recognize(file)).data.text; }
  finally { await worker.terminate(); }
}
