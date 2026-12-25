/**
 * Shared Portal Helpers (Part 11 — Student & Parent Portals)
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast, getInitials, toBackendUrl } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;
  const CHILD_STORAGE_KEY = 'smartschool_parent_active_child';

  const STUDENT_NAV = [
    { key: 'dashboard', label: 'Dashboard', href: 'student-portal.html' },
    { key: 'profile', label: 'My Profile', href: 'student-profile.html' },
    { key: 'attendance', label: 'My Attendance', href: 'student-my-attendance.html' },
    { key: 'results', label: 'My Results', href: 'student-my-results.html' },
    { key: 'assignments', label: 'My Assignments', href: 'student-my-assignments.html' },
    { key: 'fees', label: 'My Fees', href: 'student-my-fees.html' },
    { key: 'timetable', label: 'My Timetable', href: 'student-my-timetable.html' },
    { key: 'library', label: 'My Library', href: 'student-my-library.html' },
    { key: 'notifications', label: 'Notifications', href: 'student-my-notifications.html' },
  ];

  const PARENT_NAV = [
    { key: 'dashboard', label: 'Dashboard', href: 'parent-portal.html' },
    { key: 'children', label: 'My Children', href: 'parent-children.html' },
    { key: 'profile', label: 'Child Profile', href: 'parent-child-profile.html' },
    { key: 'attendance', label: 'Attendance', href: 'parent-child-attendance.html' },
    { key: 'results', label: 'Results', href: 'parent-child-results.html' },
    { key: 'assignments', label: 'Assignments', href: 'parent-child-assignments.html' },
    { key: 'fees', label: 'Fees & Receipts', href: 'parent-child-fees.html' },
    { key: 'timetable', label: 'Timetable', href: 'parent-child-timetable.html' },
    { key: 'library', label: 'Library', href: 'parent-child-library.html' },
    { key: 'notifications', label: 'Notifications', href: 'parent-notifications.html' },
  ];

  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  function fmtDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function fmtMoney(val) {
    const n = Number(val) || 0;
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function statusBadge(st) {
    switch (String(st || '').toLowerCase()) {
      case 'present':
      case 'pass':
      case 'paid':
      case 'verified':
      case 'published':
      case 'reviewed':
      case 'returned':
      case 'approved':
      case 'active':
        return 'success';
      case 'late':
      case 'partially paid':
      case 'pending':
      case 'returned for correction':
      case 'recorded':
        return 'warning';
      case 'absent':
      case 'fail':
      case 'overdue':
      case 'unpaid':
      case 'cancelled':
        return 'danger';
      case 'leave':
      case 'submitted':
      case 'issued':
        return 'info';
      default:
        return 'neutral';
    }
  }

  function renderNav(type, activeKey) {
    const items = type === 'parent' ? PARENT_NAV : STUDENT_NAV;
    const label = type === 'parent' ? 'Parent Portal' : 'Student Portal';
    const nav = document.getElementById('portalSidebarNav');
    if (nav) {
      nav.innerHTML = `
        <div class="nav-section-label">${label}</div>
        <ul class="sidebar-menu">
          ${items.map((i) => `<li><a href="${i.href}" class="sidebar-link ${i.key === activeKey ? 'is-active' : ''}" ${i.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><span class="sidebar-link-text">${escapeHtml(i.label)}</span></a></li>`).join('')}
        </ul>
      `;
    }
  }

  function showAlert(id, type, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = msg ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(msg)}</div></div>` : '';
  }

  function getStoredChildId() {
    try { return sessionStorage.getItem(CHILD_STORAGE_KEY) || ''; } catch { return ''; }
  }

  function setStoredChildId(id) {
    try { sessionStorage.setItem(CHILD_STORAGE_KEY, String(id || '')); } catch {}
  }

  function createApiHelpers() {
    const apiRequest = async (endpoint, options = {}) => {
      const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
      const res = await fetch(`${apiBase}${endpoint}`, {
        credentials: 'include',
        ...options,
        headers: {
          Accept: 'application/json',
          ...(!isFormData && options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
        },
      });
      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return { ok: false, status: 401, data: { message: 'Session expired.' } };
      }
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok && data.success !== false, status: res.status, data };
    };

    const downloadAuthFile = async (relativeApiPath, fallbackName) => {
      const clean = relativeApiPath.startsWith('/api/') ? relativeApiPath.slice(4) : relativeApiPath;
      const res = await fetch(`${apiBase}${clean}`, { credentials: 'include' });
      if (!res.ok) {
        showToast('Download failed (unauthorized or unavailable).', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fallbackName || 'download.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };

    return { apiRequest, downloadAuthFile };
  }

  async function initStudentPortal(activeKey) {
    const user = await requireAuth();
    if (!user) return null;
    if (user.role !== 'STUDENT') {
      window.location.replace(user.role === 'PARENT' ? 'parent-portal.html' : 'dashboard.html');
      return null;
    }
    document.body.classList.add('theme-student');
    initAppShell(user);
    renderNav('student', activeKey);
    return {
      user,
      ...createApiHelpers(),
      fmtDate,
      fmtMoney,
      statusBadge,
      showAlert,
      showToast,
      escapeHtml,
      getInitials,
      toBackendUrl,
    };
  }

  async function initParentPortal(activeKey, { needsChild = true } = {}) {
    const user = await requireAuth();
    if (!user) return null;
    if (user.role !== 'PARENT') {
      window.location.replace(user.role === 'STUDENT' ? 'student-portal.html' : 'dashboard.html');
      return null;
    }
    document.body.classList.add('theme-parent');
    initAppShell(user);
    renderNav('parent', activeKey);
    const helpers = createApiHelpers();

    let children = [];
    let activeChild = null;

    if (needsChild) {
      const cRes = await helpers.apiRequest('/parent-portal/children');
      children = (cRes.data && cRes.data.data) || [];
      const urlChild = new URLSearchParams(window.location.search).get('studentId');
      const saved = urlChild || getStoredChildId();
      activeChild = children.find((c) => c.id === saved) || children[0] || null;
      if (activeChild) setStoredChildId(activeChild.id);
    }

    const mountChildSelector = (onChange) => {
      const mount = document.getElementById('childSelectorMount');
      if (!mount) return;
      if (!children.length) {
        mount.innerHTML = '<div class="alert alert-warning mb-3"><div>No children are currently linked to your parent account. Please contact your school administrator.</div></div>';
        return;
      }
      mount.innerHTML = `
        <div class="child-selector-bar">
          <label for="portalChildSelect">Selected Child:</label>
          <select id="portalChildSelect">
            ${children.map((c) => `<option value="${c.id}" ${activeChild && activeChild.id === c.id ? 'selected' : ''}>${escapeHtml(c.fullName)} — ${escapeHtml(c.admissionNumber)} (${escapeHtml((c.classId || '') + '-' + (c.sectionId || ''))})</option>`).join('')}
          </select>
        </div>
      `;
      document.getElementById('portalChildSelect').addEventListener('change', (ev) => {
        const nextId = ev.target.value;
        setStoredChildId(nextId);
        activeChild = children.find((c) => c.id === nextId) || null;
        if (typeof onChange === 'function' && activeChild) onChange(activeChild);
      });
    };

    return {
      user,
      children,
      getActiveChild: () => activeChild,
      mountChildSelector,
      setStoredChildId,
      ...helpers,
      fmtDate,
      fmtMoney,
      statusBadge,
      showAlert,
      showToast,
      escapeHtml,
      getInitials,
      toBackendUrl,
    };
  }

  function renderTimetableMatrix(containerEl, entries, periods) {
    if (!containerEl) return;
    if (!periods || !periods.length) {
      containerEl.innerHTML = '<div class="empty-state">No active periods configured yet.</div>';
      return;
    }
    const activeDays = DAYS.filter((d) =>
      periods.some((p) => !Array.isArray(p.workingDays) || p.workingDays.includes(d))
    );
    const map = new Map();
    (entries || []).forEach((e) => {
      const pid = e.periodId && (e.periodId._id || e.periodId.id || e.periodId);
      map.set(`${e.dayOfWeek}::${pid}`, e);
    });
    const thead = `<thead><tr><th>Day / Period</th>${periods.map((p) => `<th>${escapeHtml(p.name)}<br><small style="font-weight:400;opacity:0.85;">${escapeHtml(p.startTime)}–${escapeHtml(p.endTime)}</small></th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${activeDays.map((day) => {
      const cols = periods.map((p) => {
        if (p.isBreak) return '<td class="tt-break-col">Break</td>';
        const e = map.get(`${day}::${p._id || p.id}`);
        if (!e) return '<td class="text-muted" style="text-align:center;">—</td>';
        const subj = e.subjectId ? e.subjectId.name : 'Subject';
        const tch = e.teacherId ? `${e.teacherId.firstName} ${e.teacherId.lastName}` : '';
        const rm = e.roomNumber ? ` • Rm ${e.roomNumber}` : '';
        return `<td><div class="tt-cell"><span class="tt-subject">${escapeHtml(subj)}</span><span class="tt-meta">${escapeHtml(tch)}${escapeHtml(rm)}</span></div></td>`;
      }).join('');
      return `<tr><th>${escapeHtml(day)}</th>${cols}</tr>`;
    }).join('')}</tbody>`;
    containerEl.innerHTML = `<table class="timetable-grid">${thead}${tbody}</table>`;
  }

  function renderProfileSections(containerEl, student) {
    const addr = [student.address, student.city, student.state, student.postalCode].filter(Boolean).join(', ');
    const avatarHtml = student.profilePhoto && student.profilePhoto.url
      ? `<img src="${escapeHtml(toBackendUrl(student.profilePhoto.url))}" alt="${escapeHtml(student.fullName)}" />`
      : escapeHtml(getInitials(student.fullName));
    containerEl.innerHTML = `
      <div class="portal-hero">
        <div class="portal-hero-left">
          <div class="portal-avatar-lg">${avatarHtml}</div>
          <div>
            <h1>${escapeHtml(student.fullName)}</h1>
            <p>Admission #: <strong>${escapeHtml(student.admissionNumber)}</strong> • Class ${escapeHtml(student.className || student.classId || '—')} - ${escapeHtml(student.sectionName || student.sectionId || '—')}</p>
          </div>
        </div>
        <span class="badge badge-${statusBadge(student.status)}">${escapeHtml(student.status)}</span>
      </div>
      <div class="panel-card mb-3">
        <div class="panel-header"><h2 class="panel-title">Personal & Contact Information (Read-Only)</h2></div>
        <div class="panel-body">
          <dl class="portal-dl">
            <div><dt>Date of Birth</dt><dd>${fmtDate(student.dateOfBirth)}</dd></div>
            <div><dt>Gender</dt><dd>${escapeHtml(student.gender || '—')}</dd></div>
            <div><dt>Blood Group</dt><dd>${escapeHtml(student.bloodGroup || '—')}</dd></div>
            <div><dt>Email</dt><dd>${escapeHtml(student.email || '—')}</dd></div>
            <div><dt>Phone</dt><dd>${escapeHtml(student.phone || '—')}</dd></div>
            <div><dt>Address</dt><dd>${escapeHtml(addr || '—')}</dd></div>
          </dl>
        </div>
      </div>
      <div class="p10-grid-2">
        <div class="panel-card">
          <div class="panel-header"><h2 class="panel-title">Academic Information</h2></div>
          <div class="panel-body">
            <dl class="portal-dl">
              <div><dt>Academic Session</dt><dd>${escapeHtml(student.academicSessionName || student.academicSession || '—')}</dd></div>
              <div><dt>Class / Section</dt><dd>${escapeHtml(student.className || student.classId || '—')} — ${escapeHtml(student.sectionName || student.sectionId || '—')}</dd></div>
              <div><dt>Roll Number</dt><dd>${escapeHtml(student.rollNumber || '—')}</dd></div>
              <div><dt>Admission Date</dt><dd>${fmtDate(student.admissionDate)}</dd></div>
            </dl>
          </div>
        </div>
        <div class="panel-card">
          <div class="panel-header"><h2 class="panel-title">Parent / Guardian Details</h2></div>
          <div class="panel-body">
            <dl class="portal-dl">
              <div><dt>Guardian Name</dt><dd>${escapeHtml(student.parentName || '—')}</dd></div>
              <div><dt>Relationship</dt><dd>${escapeHtml(student.guardianRelationship || '—')}</dd></div>
              <div><dt>Phone</dt><dd>${escapeHtml(student.parentPhone || '—')}</dd></div>
              <div><dt>Email</dt><dd>${escapeHtml(student.parentEmail || '—')}</dd></div>
            </dl>
          </div>
        </div>
      </div>
    `;
  }

  function renderResultsHtml(examinations, reportCardBasePath) {
    if (!examinations || !examinations.length) {
      return '<div class="panel-card"><div class="empty-state">No published examination results are available yet. Unpublished examinations remain hidden.</div></div>';
    }
    return examinations.map((g) => `
      <article class="result-exam-card">
        <div class="result-exam-head">
          <div>
            <h3 style="margin:0;">${escapeHtml(g.examination.name)} <span class="badge badge-neutral">${escapeHtml(g.examination.examType)}</span></h3>
            <div class="text-muted" style="font-size:0.8rem;">Published: ${fmtDate(g.examination.publishedAt)}</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-pdf="${escapeHtml(reportCardBasePath + g.examination._id)}?format=pdf" data-fn="ReportCard_${escapeHtml(g.examination.name)}.pdf">Download Report Card PDF</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Subject</th><th>Theory</th><th>Pract.</th><th>Intern.</th><th>Obtained / Max</th><th>%</th><th>Grade</th><th>Status</th><th>Remarks</th></tr></thead>
            <tbody>
              ${g.subjects.map((s) => `
                <tr>
                  <td><strong>${escapeHtml(s.subjectName)}</strong></td>
                  <td>${s.resultStatus === 'absent' ? 'AB' : s.theoryMarks}</td>
                  <td>${s.resultStatus === 'absent' ? '—' : s.practicalMarks}</td>
                  <td>${s.resultStatus === 'absent' ? '—' : s.internalMarks}</td>
                  <td><strong>${s.totalMarks}</strong> / ${s.maximumMarks}</td>
                  <td>${s.percentage}%</td>
                  <td><strong>${escapeHtml(s.grade)}</strong></td>
                  <td><span class="badge badge-${statusBadge(s.resultStatus)}">${escapeHtml(s.resultStatus)}</span></td>
                  <td>${escapeHtml(s.remarks || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="result-exam-summary">
          <span>Total: ${g.summary.totalObtained} / ${g.summary.totalMaximum}</span>
          <span>Percentage: ${g.summary.overallPercentage}%</span>
          <span>Grade: ${escapeHtml(g.summary.overallGrade)}</span>
          <span>Overall: ${escapeHtml(g.summary.overallStatus)}</span>
        </div>
      </article>
    `).join('');
  }

  function renderFeesHtml(feeData) {
    const s = feeData.summary || {};
    const invoices = feeData.invoices || [];
    const payments = feeData.payments || [];
    const concessions = feeData.concessions || [];
    return `
      <section class="portal-stats-grid">
        <article class="stat-card"><span class="stat-label">Total Fees</span><p class="stat-value">${fmtMoney(s.totalFeeAmount)}</p></article>
        <article class="stat-card"><span class="stat-label">Paid Amount</span><p class="stat-value text-success">${fmtMoney(s.totalPaidAmount)}</p></article>
        <article class="stat-card"><span class="stat-label">Outstanding Balance</span><p class="stat-value text-danger">${fmtMoney(s.outstandingBalance)}</p></article>
        <article class="stat-card"><span class="stat-label">Overdue Amount</span><p class="stat-value text-danger">${fmtMoney(s.overdueAmount)}</p></article>
        <article class="stat-card"><span class="stat-label">Approved Concessions</span><p class="stat-value">${fmtMoney(s.concessionTotal)}</p></article>
      </section>
      <section class="panel-card mb-3">
        <div class="panel-header"><h2 class="panel-title">Fee Invoices</h2></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Invoice #</th><th>Billing Period</th><th>Total</th><th>Paid</th><th>Balance</th><th>Due Date</th><th>Status</th></tr></thead>
            <tbody>
              ${invoices.length ? invoices.map((i) => `<tr><td><code>${escapeHtml(i.invoiceNumber)}</code></td><td>${escapeHtml(i.billingPeriod)}</td><td>${fmtMoney(i.totalAmount)}</td><td>${fmtMoney(i.amountPaid)}</td><td><strong>${fmtMoney(i.balanceAmount)}</strong></td><td>${fmtDate(i.dueDate)}</td><td><span class="badge badge-${statusBadge(i.status)}">${escapeHtml(i.status)}</span></td></tr>`).join('') : '<tr><td colspan="7" class="empty-state">No fee invoices found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
      <div class="p10-grid-2">
        <section class="panel-card">
          <div class="panel-header"><h2 class="panel-title">Payment History & Receipts</h2></div>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Receipt #</th><th>Date</th><th>Method</th><th>Amount</th><th>Receipt</th></tr></thead>
              <tbody>
                ${payments.length ? payments.map((p) => `<tr><td><code>${escapeHtml(p.receiptNumber)}</code></td><td>${fmtDate(p.paymentDate)}</td><td>${escapeHtml(p.paymentMethod)}</td><td>${fmtMoney(p.amount)}</td><td><a href="fee-receipt.html?id=${p._id || p.id}" class="btn btn-secondary btn-sm">View</a></td></tr>`).join('') : '<tr><td colspan="5" class="empty-state">No payments recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
        <section class="panel-card">
          <div class="panel-header"><h2 class="panel-title">Approved Concessions</h2></div>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Type</th><th>Approved Amount</th><th>Reason</th></tr></thead>
              <tbody>
                ${concessions.length ? concessions.map((c) => `<tr><td>${escapeHtml(c.concessionType)}</td><td>${fmtMoney(c.approvedAmount)}</td><td>${escapeHtml(c.reason)}</td></tr>`).join('') : '<tr><td colspan="3" class="empty-state">No approved concessions.</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  function renderLibraryHtml(libData) {
    const s = libData.summary || {};
    const issues = libData.issues || [];
    return `
      <section class="portal-stats-grid">
        <article class="stat-card"><span class="stat-label">Currently Issued</span><p class="stat-value">${s.currentlyIssuedCount || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Returned Books</span><p class="stat-value text-success">${s.returnedCount || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Overdue</span><p class="stat-value text-danger">${s.overdueCount || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Unpaid Fines</span><p class="stat-value text-danger">${fmtMoney(s.totalUnpaidFines)}</p></article>
      </section>
      <section class="panel-card">
        <div class="panel-header"><h2 class="panel-title">Library Borrowing History</h2></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Book</th><th>Accession #</th><th>Issue Date</th><th>Due Date</th><th>Return Date</th><th>Status</th><th>Fine</th></tr></thead>
            <tbody>
              ${issues.length ? issues.map((i) => `<tr><td><strong>${i.bookId ? escapeHtml(i.bookId.title) : '—'}</strong><div class="text-muted" style="font-size:0.75rem;">${i.bookId ? escapeHtml(i.bookId.author) : ''}</div></td><td><code>${i.bookId ? escapeHtml(i.bookId.accessionNumber) : '—'}</code></td><td>${fmtDate(i.issueDate)}</td><td>${fmtDate(i.dueDate)}</td><td>${fmtDate(i.returnDate)}</td><td><span class="badge badge-${statusBadge(i.isOverdue ? 'overdue' : i.status)}">${escapeHtml(i.isOverdue ? `Overdue (${i.overdueDays}d)` : i.status)}</span></td><td>${i.fineWaived ? 'Waived' : fmtMoney(i.unpaidFine)}</td></tr>`).join('') : '<tr><td colspan="7" class="empty-state">No books borrowed yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderAttendanceHtml(attData) {
    const s = attData.summary || {};
    const recs = attData.records || [];
    return `
      <section class="portal-stats-grid">
        <article class="stat-card"><span class="stat-label">Attendance %</span><p class="stat-value text-success">${s.attendancePercentage || 0}%</p></article>
        <article class="stat-card"><span class="stat-label">Present Days</span><p class="stat-value">${s.presentDays || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Absent Days</span><p class="stat-value text-danger">${s.absentDays || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Late Arrivals</span><p class="stat-value">${s.lateArrivals || 0}</p></article>
        <article class="stat-card"><span class="stat-label">Approved Leaves</span><p class="stat-value">${s.approvedLeaves || 0}</p></article>
      </section>
      <section class="panel-card mb-3">
        <div class="panel-header"><h2 class="panel-title">Attendance Calendar View</h2></div>
        <div class="panel-body">
          ${recs.length ? `<div class="att-calendar">${recs.slice(0, 62).map((r) => `<div class="att-cal-cell st-${escapeHtml(r.status)}"><strong>${fmtDate(r.date)}</strong><span>${escapeHtml(r.status.toUpperCase())}</span></div>`).join('')}</div>` : '<div class="empty-state">No attendance records found for the selected filter.</div>'}
        </div>
      </section>
      <section class="panel-card">
        <div class="panel-header"><h2 class="panel-title">Daily Records</h2></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Status</th><th>Arrival</th><th>Remarks</th></tr></thead>
            <tbody>
              ${recs.length ? recs.map((r) => `<tr><td>${fmtDate(r.date)}</td><td><span class="badge badge-${statusBadge(r.status)}">${escapeHtml(r.status)}</span></td><td>${escapeHtml(r.arrivalTime || '—')}</td><td>${escapeHtml(r.remarks || '—')}</td></tr>`).join('') : '<tr><td colspan="4" class="empty-state">No records.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderNotificationsFeed(containerEl, notifData, apiRequest, reloadFn) {
    const items = notifData.notifications || [];
    if (!items.length) {
      containerEl.innerHTML = '<div class="panel-card"><div class="empty-state">No notifications available.</div></div>';
      return;
    }
    containerEl.innerHTML = `<div class="notif-feed">${items.map((n) => {
      const id = n._id || n.id;
      return `
        <article class="notif-card ${n.isRead ? '' : 'is-unread'}">
          <div>
            <h3 class="notif-card-title">${escapeHtml(n.title)} ${n.isRead ? '' : '<span class="badge badge-info">New</span>'}</h3>
            <p class="notif-card-msg">${escapeHtml(n.message)}</p>
            <div class="notif-card-meta">
              <span class="badge badge-neutral">${escapeHtml(n.notificationType)}</span>
              <span>${fmtDate(n.publishedAt)}</span>
            </div>
          </div>
          <div>${n.isRead ? '<span class="text-muted" style="font-size:0.78rem;">Read</span>' : `<button type="button" class="btn btn-primary btn-sm" data-mark-read="${id}">Mark Read</button>`}</div>
        </article>
      `;
    }).join('')}</div>`;
    containerEl.querySelectorAll('[data-mark-read]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = await apiRequest(`/notifications/${btn.dataset.markRead}/read`, { method: 'PATCH' });
        if (r.ok && typeof reloadFn === 'function') reloadFn();
      });
    });
  }

  window.PortalUI = {
    initStudentPortal,
    initParentPortal,
    renderTimetableMatrix,
    renderProfileSections,
    renderResultsHtml,
    renderFeesHtml,
    renderLibraryHtml,
    renderAttendanceHtml,
    renderNotificationsFeed,
  };
})();
