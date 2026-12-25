import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const NOTIF_TABS = [
  { to: '/notifications', label: 'My Notifications' },
  { to: '/announcements', label: 'Manage Announcements' },
  { to: '/announcements/new', label: 'New Announcement' },
];

export function NotificationsPage() {
  const { showToast } = useToast();
  const { user, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const isStaff = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(user?.role);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/notifications?limit=50'));
    setLoading(false);
    setItems(res.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const markRead = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/notifications/${encodeURIComponent(id)}/read`), { method: 'PATCH' });
    if (res.ok) load();
  };

  const markAllRead = async () => {
    const res = await apiRequest(withSchoolUrl('/notifications/read-all'), { method: 'PATCH' });
    if (res.ok) { showToast('All Read', 'Marked all notifications as read.', 'success'); load(); }
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Notifications</h1><p className="greeting-summary">School notices, reminders, and announcements.</p></div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={markAllRead}>Mark All Read</button>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      {isStaff ? <SubNavTabs tabs={NOTIF_TABS} /> : null}
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={items}
          emptyMessage="No notifications yet."
          columns={[
            { key: 'title', label: 'Title', render: (n) => <strong>{n.title}</strong> },
            { key: 'message', label: 'Message', render: (n) => String(n.message || '').slice(0, 110) },
            { key: 'notificationType', label: 'Type' },
            { key: 'date', label: 'Date', render: (n) => fmtDate(n.publishedAt || n.createdAt) },
            { key: 'status', label: 'Read', render: (n) => n.isRead ? <span className="badge badge-neutral">Read</span> : <button type="button" className="btn btn-primary btn-sm" onClick={() => markRead(n.id || n._id)}>Mark Read</button> },
          ]}
        />
      </div>
    </div>
  );
}

export function AnnouncementsPage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/notifications?limit=50&includeExpired=true'));
    setLoading(false);
    setItems(res.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const remove = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/notifications/${encodeURIComponent(id)}`), { method: 'DELETE' });
    if (res.ok) { showToast('Deleted', 'Announcement removed.', 'success'); load(); }
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Announcements</h1><p className="greeting-summary">Manage school-wide notices.</p></div>
        <Link to="/announcements/new" className="btn btn-primary btn-sm">+ Create</Link>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={NOTIF_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={items}
          emptyMessage="No announcements found."
          columns={[
            { key: 'title', label: 'Title', render: (n) => <strong>{n.title}</strong> },
            { key: 'notificationType', label: 'Type' },
            { key: 'publishedAt', label: 'Published', render: (n) => fmtDate(n.publishedAt) },
            { key: 'actions', label: 'Actions', render: (n) => <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => remove(n.id || n._id)}>Delete</button> },
          ]}
        />
      </div>
    </div>
  );
}

export function CreateAnnouncementPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolBody } = useSchoolScope();
  const [form, setForm] = useState({ title: '', message: '', notificationType: 'General announcement' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/notifications', { method: 'POST', body: withSchoolBody(form) });
    if (res.ok) { showToast('Published', 'Announcement sent.', 'success'); navigate('/announcements'); }
    else showToast('Error', res.data?.message || 'Failed to publish.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner"><div><h1>New Announcement</h1><p className="greeting-summary">Broadcast a notice to your school.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={NOTIF_TABS} />
      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <FormField id="anTitle" label="Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required />
          <FormField
            id="anType"
            label="Type"
            value={form.notificationType}
            onChange={(e) => setForm((p) => ({ ...p, notificationType: e.target.value }))}
            options={['General announcement', 'School notice', 'Examination reminder', 'Fee due reminder', 'Timetable update'].map((v) => ({ value: v, label: v }))}
          />
          <div className="form-group">
            <label className="form-label" htmlFor="anMsg">Message *</label>
            <textarea id="anMsg" className="form-control" rows={4} value={form.message} onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))} required />
          </div>
          <button type="submit" className="btn btn-primary">Publish Notice</button>
        </div>
      </form>
    </div>
  );
}

export function RegistrationRequestsPage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [requests, setRequests] = useState([]);
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [codeForm, setCodeForm] = useState({ registrationType: 'STUDENT', maxUses: '1', expiresInDays: '7' });
  const [newCode, setNewCode] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [reqR, codeR] = await Promise.all([
      apiRequest(withSchoolUrl('/registration-requests?limit=50')),
      apiRequest(withSchoolUrl('/registration-codes?limit=50')),
    ]);
    setLoading(false);
    setRequests(reqR.data?.data || []);
    setCodes(codeR.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const act = async (id, action) => {
    const res = await apiRequest(withSchoolUrl(`/registration-requests/${encodeURIComponent(id)}/${action}`), {
      method: 'PATCH',
      body: action === 'reject' ? { rejectionReason: 'Rejected by administrator' } : {},
    });
    if (res.ok) { showToast('Updated', res.data?.message || `Request ${action}d.`, 'success'); loadAll(); }
    else showToast('Error', res.data?.message || 'Action failed.', 'error');
  };

  const generateCode = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/registration-codes', {
      method: 'POST',
      body: withSchoolBody({
        registrationType: codeForm.registrationType,
        maxUses: Number(codeForm.maxUses) || 1,
        expiresInDays: Number(codeForm.expiresInDays) || 7,
      }),
    });
    if (res.ok) {
      setNewCode(res.data?.data?.plainCode || res.data?.data?.code || '');
      showToast('Code Generated', 'Copy the code now — it is stored hashed.', 'success');
      loadAll();
    } else {
      showToast('Error', res.data?.message || 'Could not generate code.', 'error');
    }
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Registration Approvals &amp; Codes</h1><p className="greeting-summary">Approve pending sign-ups and issue expiring registration codes.</p></div>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />

      <div className="panel-card mb-3">
        <div className="panel-header"><h2 className="panel-title">Pending &amp; Recent Requests</h2></div>
        <DataTable
          loading={loading}
          rows={requests}
          emptyMessage="No registration requests found."
          columns={[
            { key: 'user', label: 'Applicant', render: (r) => <span><strong>{r.userId?.fullName || '—'}</strong><br /><small className="text-muted">{r.userId?.email}</small></span> },
            { key: 'registrationType', label: 'Role' },
            { key: 'date', label: 'Submitted', render: (r) => fmtDate(r.createdAt) },
            { key: 'status', label: 'Status', render: (r) => <span className={`badge badge-${r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning'}`}>{r.status}</span> },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => r.status === 'PENDING' ? (
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => act(r.id || r._id, 'approve')}>Approve</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(r.id || r._id, 'reject')}>Reject</button>
                </div>
              ) : '—',
            },
          ]}
        />
      </div>

      <div className="panel-card">
        <div className="panel-header"><h2 className="panel-title">Generate Registration Code</h2></div>
        <div className="panel-body">
          {newCode ? (
            <div className="alert alert-success mb-3" role="status">
              <div><strong>New Code (copy now):</strong> <code>{newCode}</code></div>
            </div>
          ) : null}
          <form onSubmit={generateCode} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
            <div style={{ minWidth: '150px' }}>
              <FormField id="gcRole" label="Type" value={codeForm.registrationType} onChange={(e) => setCodeForm((p) => ({ ...p, registrationType: e.target.value }))} options={['STUDENT', 'PARENT', 'TEACHER'].map((v) => ({ value: v, label: v }))} />
            </div>
            <div style={{ width: '110px' }}>
              <FormField id="gcUses" label="Max Uses" type="number" value={codeForm.maxUses} onChange={(e) => setCodeForm((p) => ({ ...p, maxUses: e.target.value }))} />
            </div>
            <div style={{ width: '120px' }}>
              <FormField id="gcDays" label="Valid Days" type="number" value={codeForm.expiresInDays} onChange={(e) => setCodeForm((p) => ({ ...p, expiresInDays: e.target.value }))} />
            </div>
            <div className="form-group"><button type="submit" className="btn btn-primary">Generate Code</button></div>
          </form>
          <p className="text-muted mt-2" style={{ fontSize: '0.82rem' }}>{codes.length} code(s) recorded for this school.</p>
        </div>
      </div>
    </div>
  );
}
