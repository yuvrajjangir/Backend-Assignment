/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  // Run test files sequentially to avoid SQLite singleton conflicts
  maxWorkers: 1,
  testTimeout: 60000,
};
