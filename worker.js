import { detect, seedList } from './src/detect.js';

self.onmessage = ({ data }) => {
  const { id, values, decimals, from, to, offsets } = data;
  try {
    const result = detect(values, {
      decimals,
      offsets,
      seeds: seedList(from, to),
      onProgress: (fraction) => self.postMessage({ id, type: 'progress', fraction }),
    });
    self.postMessage({ id, type: 'result', result });
  } catch (error) {
    self.postMessage({ id, type: 'error', message: error.message });
  }
};
