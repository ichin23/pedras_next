import type { NextConfig } from 'next';

const TESSERACT_TRACE_INCLUDES = [
  './node_modules/tesseract.js/src/**/*',
  './node_modules/tesseract.js-core/package.json',
  './node_modules/tesseract.js-core/index.js',
  './node_modules/tesseract.js-core/tesseract-core.js',
  './node_modules/tesseract.js-core/tesseract-core-lstm.js',
  './node_modules/tesseract.js-core/tesseract-core-simd.js',
  './node_modules/tesseract.js-core/tesseract-core-simd-lstm.js',
  './node_modules/tesseract.js-core/tesseract-core-relaxedsimd.js',
  './node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.js',
  './node_modules/tesseract.js-core/*.wasm',
  './node_modules/wasm-feature-detect/**/*',
  './node_modules/bmp-js/**/*',
  './node_modules/regenerator-runtime/**/*',
  './node_modules/is-url/**/*',
  './public/tessdata/eng.traineddata.gz',
  './node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz',
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['sharp', 'tesseract.js'],
  outputFileTracingIncludes: {
    '/api/ocr': TESSERACT_TRACE_INCLUDES,
    '/api/spike/ocr': TESSERACT_TRACE_INCLUDES,
  },
};

export default nextConfig;
