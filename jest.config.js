/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  // Run test files one at a time so they don't share the SQLite singleton concurrently
  maxWorkers: 1,
  testTimeout: 60000,
};
