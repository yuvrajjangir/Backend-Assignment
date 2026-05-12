const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

const paymentController = require('./controllers/paymentController');
const webhookController = require('./controllers/webhookController');
const idempotencyMiddleware = require('./middleware/idempotency');
const { validatePaymentInput, validateWebhookInput } = require('./middleware/validator');
const rateLimiter = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');
const paymentService = require('./services/paymentService');
const logger = require('./utils/logger');

const app = express();

// --- Global middleware ---
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(rateLimiter);

// --- Swagger / OpenAPI docs ---
const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Payment Processing System API',
      version: '1.0.0',
      description:
        'A simulated payment gateway demonstrating retry logic, idempotency, concurrency control, webhook handling, and circuit-breaker resilience.',
    },
    servers: [{ url: '/api' }],
  },
  apis: [],
});

// Manually define OpenAPI paths (cleaner than JSDoc annotations for a project this size)
swaggerSpec.paths = {
  '/payments': {
    post: {
      summary: 'Create a new payment',
      tags: ['Payments'],
      parameters: [
        {
          in: 'header',
          name: 'Idempotency-Key',
          schema: { type: 'string' },
          description: 'Unique key to prevent duplicate payments',
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['amount'],
              properties: {
                amount: { type: 'number', example: 99.99 },
                currency: { type: 'string', example: 'USD', default: 'USD' },
                description: { type: 'string', example: 'Order #12345' },
                customerEmail: { type: 'string', example: 'user@example.com' },
              },
            },
          },
        },
      },
      responses: {
        201: { description: 'Payment created' },
        400: { description: 'Validation error' },
        429: { description: 'Rate limited' },
      },
    },
    get: {
      summary: 'List all payments (paginated)',
      tags: ['Payments'],
      parameters: [
        { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
        { in: 'query', name: 'limit', schema: { type: 'integer', default: 20 } },
      ],
      responses: { 200: { description: 'List of payments' } },
    },
  },
  '/payments/{id}': {
    get: {
      summary: 'Get a single payment by ID',
      tags: ['Payments'],
      parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
      responses: {
        200: { description: 'Payment details' },
        404: { description: 'Payment not found' },
      },
    },
  },
  '/payments/{id}/process': {
    post: {
      summary: 'Process a pending payment through the gateway',
      tags: ['Payments'],
      parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
      responses: {
        200: { description: 'Processing result' },
        404: { description: 'Payment not found' },
        409: { description: 'Payment not in PENDING state' },
      },
    },
  },
  '/payments/{id}/events': {
    get: {
      summary: 'Get the full event history for a payment',
      tags: ['Payments'],
      parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
      responses: {
        200: { description: 'Event list' },
        404: { description: 'Payment not found' },
      },
    },
  },
  '/webhooks/payment': {
    post: {
      summary: 'Receive a gateway callback / webhook',
      tags: ['Webhooks'],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['paymentId', 'status'],
              properties: {
                paymentId: { type: 'string' },
                status: { type: 'string', enum: ['SUCCESS', 'FAILED'] },
                gatewayRef: { type: 'string' },
                timestamp: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
      responses: {
        200: { description: 'Webhook acknowledged' },
        400: { description: 'Invalid payload' },
        404: { description: 'Payment not found' },
      },
    },
  },
  '/health': {
    get: {
      summary: 'Health check',
      tags: ['System'],
      responses: { 200: { description: 'System health' } },
    },
  },
};

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// --- API routes ---

// Payments
app.post('/api/payments', idempotencyMiddleware, validatePaymentInput, paymentController.createPayment);
app.get('/api/payments', paymentController.listPayments);
app.get('/api/payments/:id', paymentController.getPayment);
app.post('/api/payments/:id/process', paymentController.processPayment);
app.get('/api/payments/:id/events', paymentController.getPaymentEvents);

// Webhooks
app.post('/api/webhooks/payment', validateWebhookInput, webhookController.handlePaymentCallback);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    circuitBreaker: paymentService.getCircuitBreakerState(),
  });
});

// --- Error handling ---
app.use(errorHandler);

module.exports = app;
