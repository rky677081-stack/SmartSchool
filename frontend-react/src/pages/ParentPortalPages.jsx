import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { SubNavTabs } from '../components/SubNavTabs';

const PARENT_TABS = [
  { to: '/parent', label: 'Dashboard' },
  { to: '/parent/children', label: 'Link Child' },
  { to: '/parent/child/profile', label: 'Profile' },
  { to: '/parent/child/attendance', label: 'Attendance' },
  { to: '/parent/child/results', label: 'Results' },
  { to: '/parent/child/assignments', label: 'Assignments' },
  { to: '/parent/child/fees', label: 'Fees' },
  { to: '/parent/child/timetable', label: 'Timetable' },
  { to: '/parent/child/library', label: 'Library' },
  { to: '/parent/notifications', label: 'Notices' },
];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const fmtMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

function useLinkedChildren() {
  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState(() => {
    try { return sessionStorage.getItem('smartschool_parent_child_id') || ''; } catch { return ''; }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/parent-portal/dashboard').then((res) => {
      setLoading(false);
      const list = res.data?.data?.children || [];
      setChildren(list);
      if (list.length && (!childId || !list.some((c) => (c.student?.id || c.studentId || c._id) === childId))) {
        const firstId = list[0].student?.id || list[0].studentId || list[0]._id;
        setChildId(firstId);
        try { sessionStorage.setItem('smartschool_parent_child_id', firstId); } catch { /* ignore */ }
      }
    });
  }, [childId]);

  const selectChild = (id) => {
    setChildId(id);
    try { sessionStorage.setItem('smartschool_parent_child_id', id); } catch { /* ignore */ }
  };

  return { children, childId, selectChild, loading };
}

function ChildSelector({ childrenList, value, onChange }) {
  if (!childrenList.length) return <div className="alert alert-warning mb-3">No children are linked to your account yet.</div>;
  return (
    <div className="panel-card mb-3">
      <div className="panel-body" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <label className="form-label" htmlFor="parentChildSel" style={{ margin: 0 }}>Selected Child:</label>
        <select id="parentChildSel" className="filter-select" value={value} onChange={(e) => onChange(e.target.value)}>
          {childrenList.map((c) => {
            const id = c.student?.id || c.studentId || c._id;
            const name = c.student?.fullName || c.student?.firstName || 'Child';
            return <option key={id} value={id}>{name}</option>;
          })}
        </select>
      </div>
    </div>
  );
}

export function ParentDashboardPage() {
  const { children, childId, selectChild, loading } = useLinkedChildren();
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>Parent Portal</h1><p className="greeting-summary">Monitor your children&apos;s attendance, fees, results, and notices.</p></div></section>
      <SubNavTabs tabs={PARENT_TABS} />
      <ChildSelector childrenList={children} value={childId} onChange={selectChild} />
      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Linked Children</span><p className="stat-value">{loading ? '...' : children.length}</p></article>
      </section>
    </div>
  );
}

export function ParentChildrenPage() {
  const { showToast } = useToast();
  const [form, setForm] = useState({ admissionNumber: '', registrationCode: '', relationship: 'Father' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/parent-portal/children/link', { method: 'POST', body: form });
    if (res.ok) { showToast('Linked', res.data?.message || 'Child linked successfully.', 'success'); setForm({ admissionNumber: '', registrationCode: '', relationship: 'Father' }); }
    else showToast('Error', res.data?.message || 'Could not link child.', 'error');
  };

  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>Link Another Child</h1><p className="greeting-summary">Requires an admin-issued parent link code.</p></div></section>
      <SubNavTabs tabs={PARENT_TABS} />
      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <div className="bento-grid">
            <div className="col-span-4"><FormField id="pcAdm" label="Child Admission #" value={form.admissionNumber} onChange={(e) => setForm((p) => ({ ...p, admissionNumber: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="pcCode" label="Link Code" value={form.registrationCode} onChange={(e) => setForm((p) => ({ ...p, registrationCode: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="pcRel" label="Relationship" value={form.relationship} onChange={(e) => setForm((p) => ({ ...p, relationship: e.target.value }))} options={['Father', 'Mother', 'Guardian', 'Other'].map((v) => ({ value: v, label: v }))} /></div>
          </div>
          <div className="mt-3"><button type="submit" className="btn btn-primary">Link Child</button></div>
        </div>
      </form>
    </div>
  );
}

export function ParentChildDataPage({ title, section }) {
  const { children, childId, selectChild } = useLinkedChildren();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!childId) return;
    setLoading(true);
    apiRequest(`/parent-portal/children/${encodeURIComponent(childId)}/${section}`).then((res) => {
      setLoading(false);
      setData(res.ok ? res.data?.data : null);
    });
  }, [childId, section]);

  const rows = Array.isArray(data)
    ? data
    : data?.records || data?.results || data?.assignments || data?.invoices || data?.entries || data?.issues || [];

  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>{title}</h1></div></section>
      <SubNavTabs tabs={PARENT_TABS} />
      <ChildSelector childrenList={children} value={childId} onChange={selectChild} />
      <div className="panel-card">
        {section === 'profile' ? (
          <div className="panel-body">
            {loading ? 'Loading profile...' : !data ? 'No profile data.' : (
              <div className="detail-grid">
                <div className="detail-item"><span className="detail-label">Name</span><span className="detail-value">{data.fullName || data.firstName}</span></div>
                <div className="detail-item"><span className="detail-label">Admission #</span><span className="detail-value">{data.admissionNumber}</span></div>
                <div className="detail-item"><span className="detail-label">Class</span><span className="detail-value">{data.classId} {data.sectionId}</span></div>
                <div className="detail-item"><span className="detail-label">Session</span><span className="detail-value">{data.academicSession}</span></div>
              </div>
            )}
          </div>
        ) : (
          <DataTable
            loading={loading}
            rows={rows}
            emptyMessage={`No ${section} records found.`}
            columns={
              section === 'fees'
                ? [
                    { key: 'invoiceNumber', label: 'Invoice #' },
                    { key: 'totalAmount', label: 'Total', render: (i) => fmtMoney(i.totalAmount) },
                    { key: 'balanceAmount', label: 'Balance', render: (i) => fmtMoney(i.balanceAmount) },
                    { key: 'status', label: 'Status' },
                  ]
                : section === 'attendance'
                  ? [{ key: 'date', label: 'Date', render: (r) => fmtDate(r.date) }, { key: 'status', label: 'Status' }]
                  : section === 'results'
                    ? [{ key: 'exam', label: 'Exam', render: (r) => r.examinationId?.name || '—' }, { key: 'percentage', label: '%', render: (r) => `${r.percentage ?? 0}%` }, { key: 'grade', label: 'Grade' }]
                    : section === 'assignments'
                      ? [{ key: 'title', label: 'Title' }, { key: 'dueDate', label: 'Due', render: (r) => fmtDate(r.dueDate) }, { key: 'status', label: 'Status', render: (r) => r.submission?.status || 'Pending' }]
                      : section === 'timetable'
                        ? [{ key: 'dayOfWeek', label: 'Day' }, { key: 'subject', label: 'Subject', render: (e) => e.subjectId?.name || '—' }]
                        : [{ key: 'book', label: 'Book', render: (i) => i.bookId?.title || 'Book' }, { key: 'dueDate', label: 'Due', render: (i) => fmtDate(i.dueDate) }, { key: 'status', label: 'Status' }]
            }
          />
        )}
      </div>
    </div>
  );
}

export function ParentNotificationsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/parent-portal/notifications').then((r) => {
      setLoading(false);
      setRows(r.data?.data?.notifications || r.data?.data || []);
    });
  }, []);

  const markAll = async () => {
    const r = await apiRequest('/notifications/read-all', { method: 'PATCH' });
    if (r.ok) showToast('Updated', 'Marked all read.', 'success');
  };

  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>Parent Notifications</h1></div><button type="button" className="btn btn-secondary btn-sm" onClick={markAll}>Mark All Read</button></section>
      <SubNavTabs tabs={PARENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={rows} emptyMessage="No notices yet." columns={[{ key: 'title', label: 'Title' }, { key: 'message', label: 'Message', render: (n) => String(n.message || '').slice(0, 120) }, { key: 'date', label: 'Date', render: (n) => fmtDate(n.publishedAt || n.createdAt) }]} />
      </div>
    </div>
  );
}
