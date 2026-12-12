// CodeSphere Realtime Server v1.0.8 - Automated Backup Cron & MFA Admin Operations
require('dotenv').config();
const http = require('http');
const app = require('./app');
const connectDB = require('./config/db');
const { initSocket } = require('./socket/socket');
const { attachWsProxy } = require('./middlewares/vscodeProxy.middleware');
const { initBackupCron } = require('./cron/backupCron');

const PORT = process.env.PORT || 5001;

const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

// Attach VS Code Web WebSocket proxy (terminal, file-watch, hot-reload)
attachWsProxy(server);

// Initialize automated daily database backup cron job
initBackupCron();

// Connect to MongoDB & Start HTTP server
const startServer = async () => {
  const runPostConnectTasks = async () => {
    const { createIndexes } = require('./config/indexes');
    await createIndexes().catch((err) => console.error('Failed to create database indexes:', err.message));
  };

  let conn = null;
  try {
    conn = await connectDB();
    if (conn) {
      await runPostConnectTasks();
    } else {
      console.warn('MongoDB unavailable at startup — starting server with automatic background reconnect');
    }
  } catch (err) {
    console.warn('MongoDB startup warning — starting server with automatic background reconnect:', err.message);
  }

  connectDB.startAutoReconnect(runPostConnectTasks);

  server.listen(PORT, '0.0.0.0', () => {
    const mode = conn ? 'Admin MFA & Automated Backups Active' : 'Waiting for MongoDB Reconnect';
    console.log(`Server running on port ${PORT} [${mode}]`);
  });
};

startServer();
