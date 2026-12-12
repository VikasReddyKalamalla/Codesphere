const mongoose = require('mongoose');

let inFlightConnect = null;
let reconnectTimer = null;
let listenersAttached = false;
let onConnectedHook = null;
let lastConnectError = null;

const sanitizeErrorMessage = (msg) =>
  String(msg || '').replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://***@');

const getCandidateUris = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const remoteCandidates = [
    process.env.MONGO_URI,
    process.env.MONGODB_URI,
    process.env.MONGO_URL,
    process.env.DATABASE_URL,
    process.env.MONGO_URI_PROD,
    process.env.MONGO_URI_ATLAS,
  ].filter(Boolean);

  const localCandidates = [
    'mongodb://root:rootpassword@127.0.0.1:27017/codesphere?authSource=admin',
    'mongodb://127.0.0.1:27017/codesphere',
  ];

  // In production (e.g. Render), avoid wasting startup time on 127.0.0.1 when remote URIs exist
  const combined = isProduction && remoteCandidates.length > 0
    ? remoteCandidates
    : [...remoteCandidates, ...localCandidates];

  return Array.from(new Set(combined));
};

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    if (typeof onConnectedHook === 'function') {
      Promise.resolve(onConnectedHook()).catch((err) => {
        console.error('Post-connect hook failed:', err.message);
      });
    }
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️ MongoDB disconnected. Background reconnect loop active.');
  });

  mongoose.connection.on('error', (err) => {
    console.warn('⚠️ MongoDB connection error:', err.message);
  });
};

const connectDB = async () => {
  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (inFlightConnect) {
    return inFlightConnect;
  }

  inFlightConnect = (async () => {
    const urisToTry = getCandidateUris();

    for (const uri of urisToTry) {
      const isAtlas = uri.includes('mongodb+srv');
      const isLocal = uri.includes('127.0.0.1') || uri.includes('localhost');
      try {
        console.log(`Connecting to MongoDB (${isAtlas ? 'Atlas Remote' : isLocal ? 'Local' : 'Remote'})...`);
        const conn = await mongoose.connect(uri, {
          serverSelectionTimeoutMS: isLocal ? 3000 : 15000,
          connectTimeoutMS: 15000,
          socketTimeoutMS: 45000,
          heartbeatFrequencyMS: 10000,
          maxPoolSize: parseInt(process.env.MONGO_MAX_POOL_SIZE || '50', 10),
          minPoolSize: parseInt(process.env.MONGO_MIN_POOL_SIZE || '2', 10),
          maxIdleTimeMS: 30000,
          readPreference: 'primaryPreferred',
        });
        console.log(`✓ MongoDB Connected: ${conn.connection.host} | DB Name: ${conn.connection.name}`);
        lastConnectError = null;
        return conn;
      } catch (error) {
        lastConnectError = sanitizeErrorMessage(error.message);
        console.warn(`MongoDB connection attempt failed (${isAtlas ? 'Atlas Remote' : isLocal ? uri : 'Remote URI'}): ${lastConnectError}`);
      }
    }

    console.warn('⚠️ MongoDB connection failed on all targets. Server will auto-retry in the background.');
    return null;
  })().finally(() => {
    inFlightConnect = null;
  });

  return inFlightConnect;
};

/**
 * Ensure MongoDB is connected before serving DB-backed requests, waiting briefly if a connect is in flight.
 */
connectDB.ensureConnected = async (waitMs = 4000) => {
  if (mongoose.connection.readyState === 1) return true;

  try {
    await Promise.race([
      connectDB(),
      new Promise((resolve) => setTimeout(resolve, waitMs)),
    ]);
  } catch {
    // Handled by readyState check below
  }

  return mongoose.connection.readyState === 1;
};

/**
 * Periodically retry MongoDB connection whenever disconnected so transient cloud/DNS/cold-start failures self-heal.
 */
connectDB.startAutoReconnect = (onConnected, intervalMs = 10000) => {
  if (onConnected) {
    onConnectedHook = onConnected;
  }
  if (reconnectTimer) return;

  reconnectTimer = setInterval(() => {
    if (mongoose.connection.readyState === 0 && !inFlightConnect) {
      connectDB().catch(() => {});
    }
  }, intervalMs);

  if (typeof reconnectTimer.unref === 'function') {
    reconnectTimer.unref();
  }
};

connectDB.getLastError = () => lastConnectError;

module.exports = connectDB;

