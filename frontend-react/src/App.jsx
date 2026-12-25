import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppLayout } from './components/AppLayout';
import { ROLES } from './config/navigation';
import { LoginPage } from './pages/LoginPage';
import { LandingPage } from './pages/LandingPage';
import { SignupPage } from './pages/SignupPage';
import { RegistrationPendingPage } from './pages/RegistrationPendingPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';
import { DashboardPage } from './pages/DashboardPage';
import { StudentsPage } from './pages/StudentsPage';
import { AddStudentPage } from './pages/AddStudentPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { TeachersPage } from './pages/TeachersPage';
import { AddTeacherPage } from './pages/AddTeacherPage';
import { TeacherProfilePage } from './pages/TeacherProfilePage';
import {
  AcademicOverviewPage,
  AcademicSessionsPage,
  ClassesPage,
  SectionsPage,
  SubjectsPage,
  TeacherAssignmentsPage,
} from './pages/AcademicPages';
import {
  TimetablePage,
  PeriodsPage,
  ManageTimetablePage,
  TeacherTimetablePage,
} from './pages/TimetablePages';
import {
  AssignmentsPage,
  CreateAssignmentPage,
  AssignmentDetailsPage,
  AssignmentSubmissionsPage,
} from './pages/AssignmentPages';
import {
  LibraryDashboardPage,
  LibraryBooksPage,
  AddBookPage,
  BookIssuePage,
  BookReturnPage,
  LibraryReportsPage,
} from './pages/LibraryPages';
import {
  NotificationsPage,
  AnnouncementsPage,
  CreateAnnouncementPage,
  RegistrationRequestsPage,
} from './pages/CommsAndApprovalsPages';
import {
  StudentDashboardPage,
  StudentAttendancePage as StudentMyAttendancePage,
  StudentResultsPage,
  StudentAssignmentsPage,
  StudentFeesPage,
  StudentTimetablePage,
  StudentLibraryPage,
  StudentNotificationsPage,
} from './pages/StudentPortalPages';
import {
  ParentDashboardPage,
  ParentChildrenPage,
  ParentChildDataPage,
  ParentNotificationsPage,
} from './pages/ParentPortalPages';
import {
  StudentAttendancePage,
  TeacherAttendancePage,
  LeaveManagementPage,
  AttendanceReportsPage,
} from './pages/AttendancePages';
import {
  ExaminationsPage,
  ExamSchedulesPage,
  MarksEntryPage,
  ExamResultsPage,
  ReportCardPage,
} from './pages/ExamPages';
import {
  FeesDashboardPage,
  FeeCategoriesPage,
  FeeStructuresPage,
  StudentFeeAssignmentsPage,
  FeeInvoicesPage,
  FeePaymentsPage,
  FeeReceiptPage,
  FeeConcessionsPage,
  FeeReportsPage,
} from './pages/FeePages';

const ADMIN_ROLES = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN];
const STAFF_ROLES = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER];

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Stage 1 & 2: Public & Auth */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/signup/student" element={<SignupPage fixedRole="STUDENT" />} />
            <Route path="/signup/parent" element={<SignupPage fixedRole="PARENT" />} />
            <Route path="/signup/teacher" element={<SignupPage fixedRole="TEACHER" />} />
            <Route path="/registration-pending" element={<RegistrationPendingPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            {/* Protected App Shell */}
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout pageTitle="Workspace" />}>
                {/* Stage 3: Dashboard */}
                <Route path="/dashboard" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><DashboardPage /></ProtectedRoute>} />

                {/* Stage 4: Students & Teachers */}
                <Route path="/students" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><StudentsPage /></ProtectedRoute>} />
                <Route path="/students/new" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AddStudentPage /></ProtectedRoute>} />
                <Route path="/students/:id/edit" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AddStudentPage /></ProtectedRoute>} />
                <Route path="/students/:id" element={<StudentProfilePage />} />

                <Route path="/teachers" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><TeachersPage /></ProtectedRoute>} />
                <Route path="/teachers/new" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AddTeacherPage /></ProtectedRoute>} />
                <Route path="/teachers/:id/edit" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AddTeacherPage /></ProtectedRoute>} />
                <Route path="/teachers/:id" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><TeacherProfilePage /></ProtectedRoute>} />

                {/* Stage 5: Attendance (4) */}
                <Route path="/attendance" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><StudentAttendancePage /></ProtectedRoute>} />
                <Route path="/attendance/teachers" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><TeacherAttendancePage /></ProtectedRoute>} />
                <Route path="/leaves" element={<LeaveManagementPage />} />
                <Route path="/attendance/reports" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><AttendanceReportsPage /></ProtectedRoute>} />

                {/* Stage 5: Examinations (5) */}
                <Route path="/examinations" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ExaminationsPage /></ProtectedRoute>} />
                <Route path="/examinations/schedules" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ExamSchedulesPage /></ProtectedRoute>} />
                <Route path="/examinations/marks" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><MarksEntryPage /></ProtectedRoute>} />
                <Route path="/examinations/results" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ExamResultsPage /></ProtectedRoute>} />
                <Route path="/examinations/report-card" element={<ReportCardPage />} />

                {/* Stage 5: Fees (9) */}
                <Route path="/fees" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeesDashboardPage /></ProtectedRoute>} />
                <Route path="/fees/categories" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeeCategoriesPage /></ProtectedRoute>} />
                <Route path="/fees/structures" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeeStructuresPage /></ProtectedRoute>} />
                <Route path="/fees/assignments" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><StudentFeeAssignmentsPage /></ProtectedRoute>} />
                <Route path="/fees/invoices" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeeInvoicesPage /></ProtectedRoute>} />
                <Route path="/fees/payments" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeePaymentsPage /></ProtectedRoute>} />
                <Route path="/fees/receipts/:id" element={<FeeReceiptPage />} />
                <Route path="/fees/concessions" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeeConcessionsPage /></ProtectedRoute>} />
                <Route path="/fees/reports" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><FeeReportsPage /></ProtectedRoute>} />

                {/* Stage 6: Academics (6) */}
                <Route path="/academic" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><AcademicOverviewPage /></ProtectedRoute>} />
                <Route path="/academic/sessions" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AcademicSessionsPage /></ProtectedRoute>} />
                <Route path="/academic/classes" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ClassesPage /></ProtectedRoute>} />
                <Route path="/academic/sections" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><SectionsPage /></ProtectedRoute>} />
                <Route path="/academic/subjects" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><SubjectsPage /></ProtectedRoute>} />
                <Route path="/academic/teacher-assignments" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><TeacherAssignmentsPage /></ProtectedRoute>} />

                {/* Stage 6: Timetable (4) */}
                <Route path="/timetable" element={<TimetablePage />} />
                <Route path="/timetable/periods" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><PeriodsPage /></ProtectedRoute>} />
                <Route path="/timetable/manage" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><ManageTimetablePage /></ProtectedRoute>} />
                <Route path="/timetable/teacher" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><TeacherTimetablePage /></ProtectedRoute>} />

                {/* Stage 6: Assignments (4) */}
                <Route path="/assignments" element={<AssignmentsPage />} />
                <Route path="/assignments/new" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><CreateAssignmentPage /></ProtectedRoute>} />
                <Route path="/assignments/:id" element={<AssignmentDetailsPage />} />
                <Route path="/assignments/:id/submissions" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><AssignmentSubmissionsPage /></ProtectedRoute>} />

                {/* Stage 6: Library (6) */}
                <Route path="/library" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><LibraryDashboardPage /></ProtectedRoute>} />
                <Route path="/library/books" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><LibraryBooksPage /></ProtectedRoute>} />
                <Route path="/library/books/new" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><AddBookPage /></ProtectedRoute>} />
                <Route path="/library/issue" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><BookIssuePage /></ProtectedRoute>} />
                <Route path="/library/return" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><BookReturnPage /></ProtectedRoute>} />
                <Route path="/library/reports" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><LibraryReportsPage /></ProtectedRoute>} />

                {/* Stage 6: Notifications & Approvals (4) */}
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/announcements" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><AnnouncementsPage /></ProtectedRoute>} />
                <Route path="/announcements/new" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><CreateAnnouncementPage /></ProtectedRoute>} />
                <Route path="/registration-requests" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><RegistrationRequestsPage /></ProtectedRoute>} />

                {/* Stage 6: Student Portal (8) */}
                <Route path="/student" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentDashboardPage /></ProtectedRoute>} />
                <Route path="/student/attendance" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentMyAttendancePage /></ProtectedRoute>} />
                <Route path="/student/results" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentResultsPage /></ProtectedRoute>} />
                <Route path="/student/assignments" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentAssignmentsPage /></ProtectedRoute>} />
                <Route path="/student/fees" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentFeesPage /></ProtectedRoute>} />
                <Route path="/student/timetable" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentTimetablePage /></ProtectedRoute>} />
                <Route path="/student/library" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentLibraryPage /></ProtectedRoute>} />
                <Route path="/student/notifications" element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]}><StudentNotificationsPage /></ProtectedRoute>} />

                {/* Stage 6: Parent Portal (10) */}
                <Route path="/parent" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentDashboardPage /></ProtectedRoute>} />
                <Route path="/parent/children" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildrenPage /></ProtectedRoute>} />
                <Route path="/parent/child/profile" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Profile" section="profile" /></ProtectedRoute>} />
                <Route path="/parent/child/attendance" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Attendance" section="attendance" /></ProtectedRoute>} />
                <Route path="/parent/child/results" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Results" section="results" /></ProtectedRoute>} />
                <Route path="/parent/child/assignments" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Assignments" section="assignments" /></ProtectedRoute>} />
                <Route path="/parent/child/fees" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Fees" section="fees" /></ProtectedRoute>} />
                <Route path="/parent/child/timetable" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Timetable" section="timetable" /></ProtectedRoute>} />
                <Route path="/parent/child/library" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentChildDataPage title="Child Library" section="library" /></ProtectedRoute>} />
                <Route path="/parent/notifications" element={<ProtectedRoute allowedRoles={[ROLES.PARENT]}><ParentNotificationsPage /></ProtectedRoute>} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
