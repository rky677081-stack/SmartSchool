const mongoose = require('mongoose');

const PLACEHOLDER_VALUE = 'YOUR_NEW_MONGODB_ATLAS_CONNECTION_STRING';
let listenersRegistered = false;

/**
 * Removes any MongoDB connection string credentials from error messages
 * so secrets are never accidentally printed to logs.
 */
function sanitizeErrorMessage(message) {
  if (!message || typeof message !== 'string') {
    return 'Unknown database error';
  }
  return message.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://<redacted>@');
}

function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB Atlas disconnected.');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('MongoDB Atlas reconnected.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB Atlas runtime error:', sanitizeErrorMessage(err.message));
  });

  listenersRegistered = true;
}

/**
 * Connects to MongoDB Atlas using the URI stored in process.env.MONGODB_URI.
 * Never logs or exposes credentials.
 */
async function connectDB() {
  const mongoUri = process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '';

  if (!mongoUri || mongoUri === PLACEHOLDER_VALUE || mongoUri.includes('<db_password>')) {
    throw new Error(
      'MONGODB_URI is not configured yet. Open backend/.env and replace the placeholder with your newly rotated MongoDB Atlas password.'
    );
  }

  if (!/^mongodb(\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error(
      'MONGODB_URI format is invalid. It must start with "mongodb://" or "mongodb+srv://".'
    );
  }

  registerConnectionListeners();

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
    });

    const dbName = conn.connection.name || 'default';
    console.log(`MongoDB Atlas connected successfully (database: ${dbName}).`);
    return conn;
  } catch (err) {
    const safeMessage = sanitizeErrorMessage(err.message);
    throw new Error(`MongoDB Atlas connection failed: ${safeMessage}`, { cause: err });
  }
}

module.exports = connectDB;
