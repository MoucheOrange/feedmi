const Module = require('module');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
  if (req === '@react-native-async-storage/async-storage') return require.resolve('./async-storage.js');
  if (req === 'react-native-url-polyfill/auto') return require.resolve('./async-storage.js');
  return orig.call(this, req, ...rest);
};
