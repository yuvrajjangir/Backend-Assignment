const app = require('./app');
const config = require('./config');
const logger = require('./utils/logger');
const { initDatabase } = require('./database/connection');

/**
 * Boot the server.
 *
 * We initialise the database first (sql.js loads asynchronously),
 * then start listening. This file is separated from app.js so that
 * tests can import the Express app without starting the listener.
 */
async function start() {
  await initDatabase();

  const server = app.listen(config.port, () => {
    logger.info('Payment Processing System is running', {
      port: config.port,
      environment: config.env,
      docs: `http://localhost:${config.port}/api-docs`,
    });
  });

  // Graceful shutdown on SIGTERM / SIGINT
  const shutdown = () => {
    logger.info('Shutting down gracefully…');
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return server;
}

start().catch((err) => {
  logger.error('Failed to start server', { error: err.message });
  process.exit(1);
});
