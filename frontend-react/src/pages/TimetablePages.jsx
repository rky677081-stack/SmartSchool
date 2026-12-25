import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const TIMETABLE_TABS = [
  { to: '/timetable', label: 'Class Timetable' },
  { to: '/timetable/teacher', label: 'Teacher Timetable' },
  { to: '/timetable/periods', label: 'Periods' },
  { to: '/timetable/manage', label: 'Manage Timetable' },
];

export function TimetablePage() {
  const { user, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user?.role === 'STUDENT') {
      setLoading(true);
      apiRequest('/timetable/student/me').then((r) => {
        setLoading(false);
        setEntries(r.data?.data || r.data?.entries || []);
      });
      return;
    }
    apiRequest(withSchoolUrl('/classes?limit=100')).then((r) => {
      const list = r.data?.classes || r.data?.data || [];
      setClasses(list);
      if (list.length && !classId) setClassId(list[0].id || list[0]._id);
    });
  }, [user?.role, withSchoolUrl, classId]);

  useEffect(() => {
    if (!classId || user?.role === 'STUDENT') return;
    setLoading(true);
    apiRequest(withSchoolUrl(`/timetable/class/${encodeURIComponent(classId)}`)).then((r) => {
      setLoading(false);
      setEntries(r.data?.data || r.data?.entries || []);
    });
  }, [classId, user?.role, withSchoolUrl]);

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Timetable</h1><p className="greeting-summary">Weekly class schedule and period timings.</p></div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>Print</button>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      {user?.role !== 'STUDENT' && user?.role !== 'PARENT' ? <SubNavTabs tabs={TIMETABLE_TABS} /> : null}
      <div className="panel-card">
        {user?.role !== 'STUDENT' ? (
          <div className="panel-header">
            <select className="filter-select" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Select class...</option>
              {classes.map((c) => <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>)}
            </select>
          </div>
        ) : null}
        <DataTable
          loading={loading}
          rows={entries}
          emptyMessage="No timetable entries configured yet."
          columns={[
            { key: 'dayOfWeek', label: 'Day' },
            { key: 'period', label: 'Period', render: (e) => e.periodId ? `${e.periodId.name} (${e.periodId.startTime}–${e.periodId.endTime})` : '—' },
            { key: 'subject', label: 'Subject', render: (e) => e.subjectId?.name || '—' },
            { key: 'teacher', label: 'Teacher', render: (e) => e.teacherId ? `${e.teacherId.firstName || ''} ${e.teacherId.lastName || ''}`.trim() : '—' },
            { key: 'roomNumber', label: 'Room', render: (e) => e.roomNumber || '—' },
          ]}
        />
      </div>
    </div>
  );
}

export function PeriodsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', periodNumber: '1', startTime: '09:00', endTime: '09:45', isBreak: false });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/periods'));
    setLoading(false);
    setRows(res.data?.data || res.data?.periods || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/periods', { method: 'POST', body: withSchoolBody({ ...form, periodNumber: Number(form.periodNumber) }) });
    if (res.ok) { showToast('Period Created', 'Saved.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Failed to save period.', 'error');
  };

  const handleDelete = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/periods/${encodeURIComponent(id)}`), { method: 'DELETE' });
    if (res.ok) { showToast('Deleted', 'Period removed.', 'success'); load(); }
    else showToast('Error', res.data?.message || 'Failed.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Periods</h1><p className="greeting-summary">Configure school bell timings and break slots.</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Add Period</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={TIMETABLE_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No periods configured yet."
          columns={[
            { key: 'periodNumber', label: '#' },
            { key: 'name', label: 'Name', render: (r) => <strong>{r.name}</strong> },
            { key: 'time', label: 'Timing', render: (r) => `${r.startTime} – ${r.endTime}` },
            { key: 'isBreak', label: 'Type', render: (r) => r.isBreak ? <span className="badge badge-warning">Break</span> : <span className="badge badge-info">Class</span> },
            { key: 'actions', label: 'Actions', render: (r) => isAdmin ? <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => handleDelete(r.id || r._id)}>Delete</button> : '—' },
          ]}
        />
      </div>
      <Modal isOpen={modalOpen} title="Add Period" onClose={() => setModalOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="periodForm" className="btn btn-primary">Create</button></>}>
        <form id="periodForm" onSubmit={handleCreate}>
          <FormField id="prName" label="Name" placeholder="Period 1" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="prNum" label="Period Number" type="number" value={form.periodNumber} onChange={(e) => setForm((p) => ({ ...p, periodNumber: e.target.value }))} required />
          <FormField id="prStart" label="Start Time (HH:MM)" value={form.startTime} onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))} required />
          <FormField id="prEnd" label="End Time (HH:MM)" value={form.endTime} onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))} required />
          <label className="checkbox-label"><input type="checkbox" checked={form.isBreak} onChange={(e) => setForm((p) => ({ ...p, isBreak: e.target.checked }))} /> <span>Is break / lunch period</span></label>
        </form>
      </Modal>
    </div>
  );
}

export function ManageTimetablePage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/timetable?limit=100'));
    setLoading(false);
    setRows(res.data?.data || res.data?.entries || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/timetable/${encodeURIComponent(id)}`), { method: 'DELETE' });
    if (res.ok) { showToast('Removed', 'Entry deleted.', 'success'); load(); }
    else showToast('Error', res.data?.message || 'Could not remove entry.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Manage Timetable</h1><p className="greeting-summary">Review and remove scheduled timetable entries.</p></div>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={TIMETABLE_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No timetable entries found."
          columns={[
            { key: 'dayOfWeek', label: 'Day' },
            { key: 'class', label: 'Class', render: (e) => e.classId?.name || '—' },
            { key: 'period', label: 'Period', render: (e) => e.periodId?.name || '—' },
            { key: 'subject', label: 'Subject', render: (e) => e.subjectId?.name || '—' },
            { key: 'teacher', label: 'Teacher', render: (e) => e.teacherId ? `${e.teacherId.firstName || ''} ${e.teacherId.lastName || ''}`.trim() : '—' },
            { key: 'actions', label: 'Actions', render: (e) => <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => handleDelete(e.id || e._id)}>Delete</button> },
          ]}
        />
      </div>
    </div>
  );
}

export function TeacherTimetablePage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [teachers, setTeachers] = useState([]);
  const [teacherId, setTeacherId] = useState('');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest(withSchoolUrl('/teachers?limit=100')).then((r) => {
      const list = r.data?.teachers || r.data?.data || [];
      setTeachers(list);
      if (list.length && !teacherId) setTeacherId(list[0].id || list[0]._id);
    });
  }, [withSchoolUrl, teacherId]);

  useEffect(() => {
    if (!teacherId) return;
    setLoading(true);
    apiRequest(withSchoolUrl(`/timetable/teacher/${encodeURIComponent(teacherId)}`)).then((r) => {
      setLoading(false);
      setEntries(r.data?.data || r.data?.entries || []);
    });
  }, [teacherId, withSchoolUrl]);

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Teacher Timetable</h1><p className="greeting-summary">Inspect faculty teaching periods.</p></div>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={TIMETABLE_TABS} />
      <div className="panel-card">
        <div className="panel-header">
          <select className="filter-select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">Select teacher...</option>
            {teachers.map((t) => <option key={t.id || t._id} value={t.id || t._id}>{t.fullName || `${t.firstName} ${t.lastName}`}</option>)}
          </select>
        </div>
        <DataTable
          loading={loading}
          rows={entries}
          emptyMessage="No teaching slots found for this teacher."
          columns={[
            { key: 'dayOfWeek', label: 'Day' },
            { key: 'period', label: 'Period', render: (e) => e.periodId ? `${e.periodId.name} (${e.periodId.startTime}–${e.periodId.endTime})` : '—' },
            { key: 'class', label: 'Class', render: (e) => e.classId?.name || '—' },
            { key: 'subject', label: 'Subject', render: (e) => e.subjectId?.name || '—' },
            { key: 'roomNumber', label: 'Room', render: (e) => e.roomNumber || '—' },
          ]}
        />
      </div>
    </div>
  );
}
