const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from backend/.env before importing other modules
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');

const connectDB = require('./config/database');
const { getJwtSecret } = require('./utils/token');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const academicSessionRoutes = require('./routes/academicSessionRoutes');
const classRoutes = require('./routes/classRoutes');
const sectionRoutes = require('./routes/sectionRoutes');
const subjectRoutes = require('./routes/subjectRoutes');
const teacherAssignmentRoutes = require('./routes/teacherAssignmentRoutes');
const academicRoutes = require('./routes/academicRoutes');
const studentAttendanceRoutes = require('./routes/studentAttendanceRoutes');
const teacherAttendanceRoutes = require('./routes/teacherAttendanceRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const examinationRoutes = require('./routes/examinationRoutes');
const examScheduleRoutes = require('./routes/examScheduleRoutes');
const gradeRoutes = require('./routes/gradeRoutes');
const examResultRoutes = require('./routes/examResultRoutes');
const feeCategoryRoutes = require('./routes/feeCategoryRoutes');
const feeStructureRoutes = require('./routes/feeStructureRoutes');
const studentFeeAssignmentRoutes = require('./routes/studentFeeAssignmentRoutes');
const feeInvoiceRoutes = require('./routes/feeInvoiceRoutes');
const feePaymentRoutes = require('./routes/feePaymentRoutes');
const feeConcessionRoutes = require('./routes/feeConcessionRoutes');
const feeReportRoutes = require('./routes/feeReportRoutes');
const periodRoutes = require('./routes/periodRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const assignmentSubmissionRoutes = require('./routes/assignmentSubmissionRoutes');
const libraryRoutes = require('./routes/libraryRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const parentStudentRoutes = require('./routes/parentStudentRoutes');
const studentPortalRoutes = require('./routes/studentPortalRoutes');
const parentPortalRoutes = require('./routes/parentPortalRoutes');
const registrationCodeRoutes = require('./routes/registrationCodeRoutes');
const registrationRequestRoutes = require('./routes/registrationRequestRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const allowedOrigins = (process.env.FRONTEND_URL || 'http://127.0.0.1:5500,http://127.0.0.1:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

// Security headers (same-site CORP lets our frontend port display authorized student photos)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
  })
);

// CORS configuration (supports comma-separated FRONTEND_URL origins with credentials)
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no Origin header (e.g., direct browser visits, Postman, curl)
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/$/, '');
      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS policy'));
    },
    credentials: true,
  })
);

// Parse incoming JSON request bodies (limited to reduce payload abuse)
app.use(express.json({ limit: '10kb' }));

// Parse HTTP-only cookies for JWT authentication
app.use(cookieParser());

// Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/academic-sessions', academicSessionRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/sections', sectionRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/teacher-assignments', teacherAssignmentRoutes);
app.use('/api/academic', academicRoutes);
app.use('/api/student-attendance', studentAttendanceRoutes);
app.use('/api/teacher-attendance', teacherAttendanceRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/examinations', examinationRoutes);
app.use('/api/exam-schedules', examScheduleRoutes);
app.use('/api/grade-scales', gradeRoutes);
app.use('/api/exam-results', examResultRoutes);
app.use('/api/fee-categories', feeCategoryRoutes);
app.use('/api/fee-structures', feeStructureRoutes);
app.use('/api/student-fee-assignments', studentFeeAssignmentRoutes);
app.use('/api/fee-invoices', feeInvoiceRoutes);
app.use('/api/fee-payments', feePaymentRoutes);
app.use('/api/fee-concessions', feeConcessionRoutes);
app.use('/api/fees', feeReportRoutes);
app.use('/api/periods', periodRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/assignment-submissions', assignmentSubmissionRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/parent-students', parentStudentRoutes);
app.use('/api/student-portal', studentPortalRoutes);
app.use('/api/parent-portal', parentPortalRoutes);
app.use('/api/registration-codes', registrationCodeRoutes);
app.use('/api/registration-requests', registrationRequestRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/dashboard', dashboardRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// Global error handler (never leaks sensitive info or production stack traces)
app.use((err, req, res, next) => {
  const statusCode = err.message === 'Not allowed by CORS policy' ? 403 : err.status || 500;

  if (NODE_ENV === 'development') {
    console.error(`Request error [${statusCode}]:`, err.message);
  }

  res.status(statusCode).json({
    success: false,
    message: statusCode === 500 && NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error',
  });
});

async function startServer() {
  try {
    // Validate required authentication secrets before starting
    getJwtSecret();

    // Connect to MongoDB Atlas before accepting HTTP requests
    await connectDB();

    const server = app.listen(PORT, () => {
      console.log(`SmartSchool server running on http://localhost:${PORT} (${NODE_ENV})`);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Startup failed: Port ${PORT} is already in use.`);
      } else {
        console.error('Server error:', err.message);
      }
      process.exit(1);
    });

    // Graceful shutdown
    const shutdown = async (signal) => {
      console.log(`\nReceived ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        try {
          await mongoose.connection.close();
          console.log('MongoDB connection closed.');
          process.exit(0);
        } catch (closeErr) {
          console.error('Error closing MongoDB connection:', closeErr.message);
          process.exit(1);
        }
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Startup failed:', err.message);
    process.exit(1);
  }
}

startServer();
