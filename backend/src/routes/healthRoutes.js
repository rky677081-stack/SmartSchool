const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

const DB_STATE_LABELS = {
  0: 'Disconnected',
  1: 'Connected',
  2: 'Connecting',
  3: 'Disconnecting',
  99: 'Uninitialized',
};

/**
 * GET /api/health
 * Reports API status and current MongoDB Atlas connection state.
 */
router.get('/', (req, res) => {
  const readyState = mongoose.connection.readyState;
  const isConnected = readyState === 1;
  const databaseStatus = DB_STATE_LABELS[readyState] || 'Disconnected';

  if (!isConnected) {
    return res.status(503).json({
      success: false,
      message: 'SmartSchool API is running, but database is unavailable',
      database: databaseStatus,
    });
  }

  return res.status(200).json({
    success: true,
    message: 'SmartSchool API is running successfully',
    database: 'Connected',
  });
});

module.exports = router;
