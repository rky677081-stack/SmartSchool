import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const LIB_TABS = [
  { to: '/library', label: 'Overview' },
  { to: '/library/books', label: 'Books' },
  { to: '/library/books/new', label: 'Add Book' },
  { to: '/library/issue', label: 'Issue' },
  { to: '/library/return', label: 'Return & Fines' },
  { to: '/library/reports', label: 'Reports' },
];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const fmtMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export function LibraryDashboardPage() {
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [stats, setStats] = useState(null);
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [issR, stR] = await Promise.all([
      apiRequest(withSchoolUrl('/library/issues?limit=10')),
      isAdmin ? apiRequest(withSchoolUrl('/library/stats')) : Promise.resolve({ ok: false }),
    ]);
    setLoading(false);
    setIssues(issR.data?.data || []);
    setStats(stR.ok ? stR.data?.data : null);
  }, [isAdmin, withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Library</h1><p className="greeting-summary">Inventory, borrowing records, and overdue fines.</p></div>
        {isAdmin ? <Link to="/library/books/new" className="btn btn-primary btn-sm">+ Add Book</Link> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={isAdmin ? LIB_TABS : LIB_TABS.slice(0, 2)} />
      {stats ? (
        <section className="stats-grid is-four-col">
          <article className="stat-card"><span className="stat-label">Book Titles</span><p className="stat-value">{stats.totalTitles ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Available Copies</span><p className="stat-value">{stats.availableCopies ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Issued Copies</span><p className="stat-value">{stats.issuedCopies ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Overdue</span><p className="stat-value">{stats.overdueCount ?? 0}</p></article>
        </section>
      ) : null}
      <div className="panel-card">
        <div className="panel-header"><h2 className="panel-title">Recent Issues</h2></div>
        <DataTable
          loading={loading}
          rows={issues}
          emptyMessage="No borrowing records found."
          columns={[
            { key: 'book', label: 'Book', render: (i) => <strong>{i.bookId?.title || 'Book'}</strong> },
            { key: 'borrower', label: 'Borrower', render: (i) => i.borrowerId ? `${i.borrowerId.firstName || ''} ${i.borrowerId.lastName || ''}`.trim() : '—' },
            { key: 'dueDate', label: 'Due Date', render: (i) => fmtDate(i.dueDate) },
            { key: 'status', label: 'Status', render: (i) => <span className={`badge badge-${i.isOverdue ? 'danger' : 'info'}`}>{i.isOverdue ? 'Overdue' : i.status}</span> },
          ]}
        />
      </div>
    </div>
  );
}

export function LibraryBooksPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [books, setBooks] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl(`/library/books?limit=100${q.trim() ? `&search=${encodeURIComponent(q.trim())}` : ''}`));
    setLoading(false);
    setBooks(res.data?.data || []);
  }, [q, withSchoolUrl]);

  useEffect(() => { const t = window.setTimeout(load, 200); return () => window.clearTimeout(t); }, [load]);

  const handleDeactivate = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/library/books/${encodeURIComponent(id)}`), { method: 'DELETE' });
    if (res.ok) { showToast('Removed', 'Book deactivated.', 'success'); load(); }
    else showToast('Error', res.data?.message || 'Failed.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Library Books</h1><p className="greeting-summary">Search catalog by title, author, ISBN, or accession #.</p></div>
        {isAdmin ? <Link to="/library/books/new" className="btn btn-primary btn-sm">+ Add Book</Link> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={isAdmin ? LIB_TABS : LIB_TABS.slice(0, 2)} />
      <div className="panel-card">
        <div className="panel-header">
          <input type="search" className="filter-input" placeholder="Search books..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <DataTable
          loading={loading}
          rows={books}
          emptyMessage="No books found."
          columns={[
            { key: 'title', label: 'Title', render: (b) => <strong>{b.title}</strong> },
            { key: 'author', label: 'Author' },
            { key: 'category', label: 'Category', render: (b) => b.category || '—' },
            { key: 'accessionNumber', label: 'Accession #' },
            { key: 'copies', label: 'Available / Total', render: (b) => `${b.availableCopies} / ${b.totalCopies}` },
            { key: 'actions', label: 'Actions', render: (b) => isAdmin ? <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => handleDeactivate(b.id || b._id)}>Remove</button> : '—' },
          ]}
        />
      </div>
    </div>
  );
}

export function AddBookPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolBody } = useSchoolScope();
  const [form, setForm] = useState({ title: '', author: '', isbn: '', category: 'General', accessionNumber: '', totalCopies: '1', shelfLocation: '' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/library/books', { method: 'POST', body: withSchoolBody({ ...form, totalCopies: Number(form.totalCopies) }) });
    if (res.ok) { showToast('Book Added', 'Added to catalog.', 'success'); navigate('/library/books'); }
    else showToast('Error', res.data?.message || 'Could not add book.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner"><div><h1>Add Book</h1><p className="greeting-summary">Add a new book record to the school library.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={LIB_TABS} />
      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <div className="bento-grid">
            <div className="col-span-6"><FormField id="bkTitle" label="Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required /></div>
            <div className="col-span-6"><FormField id="bkAuthor" label="Author" value={form.author} onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="bkIsbn" label="ISBN" value={form.isbn} onChange={(e) => setForm((p) => ({ ...p, isbn: e.target.value }))} /></div>
            <div className="col-span-4"><FormField id="bkCat" label="Category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="bkAcc" label="Accession Number" value={form.accessionNumber} onChange={(e) => setForm((p) => ({ ...p, accessionNumber: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="bkCopies" label="Total Copies" type="number" value={form.totalCopies} onChange={(e) => setForm((p) => ({ ...p, totalCopies: e.target.value }))} required /></div>
            <div className="col-span-4"><FormField id="bkShelf" label="Shelf Location" value={form.shelfLocation} onChange={(e) => setForm((p) => ({ ...p, shelfLocation: e.target.value }))} /></div>
          </div>
          <div className="mt-3"><button type="submit" className="btn btn-primary">Save Book</button></div>
        </div>
      </form>
    </div>
  );
}

export function BookIssuePage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [books, setBooks] = useState([]);
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState({ bookId: '', borrowerType: 'student', borrowerId: '', dueDate: '' });

  useEffect(() => {
    Promise.all([
      apiRequest(withSchoolUrl('/library/books?limit=100')),
      apiRequest(withSchoolUrl('/students?limit=100')),
    ]).then(([bR, sR]) => {
      setBooks(bR.data?.data || []);
      setStudents(sR.data?.students || []);
    });
  }, [withSchoolUrl]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/library/issues', { method: 'POST', body: withSchoolBody(form) });
    if (res.ok) showToast('Book Issued', 'Borrowing record created.', 'success');
    else showToast('Error', res.data?.message || 'Could not issue book.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner"><div><h1>Issue Book</h1><p className="greeting-summary">Lend an available book to a student or teacher.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={LIB_TABS} />
      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <div className="bento-grid">
            <div className="col-span-6"><FormField id="biBook" label="Book" value={form.bookId} onChange={(e) => setForm((p) => ({ ...p, bookId: e.target.value }))} required options={[{ value: '', label: 'Select book...' }, ...books.map((b) => ({ value: b.id || b._id, label: `${b.title} (${b.availableCopies} avail)` }))]} /></div>
            <div className="col-span-6"><FormField id="biBorrower" label="Student" value={form.borrowerId} onChange={(e) => setForm((p) => ({ ...p, borrowerId: e.target.value }))} required options={[{ value: '', label: 'Select student...' }, ...students.map((s) => ({ value: s.id || s._id, label: `${s.fullName || s.firstName} (${s.admissionNumber})` }))]} /></div>
            <div className="col-span-4"><FormField id="biDue" label="Due Date" type="date" value={form.dueDate} onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))} required /></div>
          </div>
          <div className="mt-3"><button type="submit" className="btn btn-primary">Issue Book</button></div>
        </div>
      </form>
    </div>
  );
}

export function BookReturnPage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/library/issues?limit=100'));
    setLoading(false);
    setIssues(res.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const act = async (id, action) => {
    const res = await apiRequest(withSchoolUrl(`/library/issues/${encodeURIComponent(id)}/${action}`), { method: 'PATCH', body: action === 'waive-fine' ? { reason: 'Waived by admin' } : {} });
    if (res.ok) { showToast('Updated', `Action "${action}" completed.`, 'success'); load(); }
    else showToast('Error', res.data?.message || 'Action failed.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner"><div><h1>Return &amp; Fines</h1><p className="greeting-summary">Return, renew, pay or waive library fines.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={LIB_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={issues}
          emptyMessage="No borrowing records."
          columns={[
            { key: 'book', label: 'Book', render: (i) => i.bookId?.title || 'Book' },
            { key: 'dueDate', label: 'Due', render: (i) => fmtDate(i.dueDate) },
            { key: 'fine', label: 'Fine', render: (i) => fmtMoney(i.fineAmount) },
            { key: 'status', label: 'Status', render: (i) => <span className={`badge badge-${i.isOverdue ? 'danger' : 'info'}`}>{i.status}</span> },
            {
              key: 'actions',
              label: 'Actions',
              render: (i) => {
                const iid = i.id || i._id;
                return (
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {i.status !== 'returned' ? <button type="button" className="btn btn-primary btn-sm" onClick={() => act(iid, 'return')}>Return</button> : null}
                    {i.status !== 'returned' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(iid, 'renew')}>Renew</button> : null}
                    {i.fineAmount > 0 && !i.finePaid ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(iid, 'pay-fine')}>Pay Fine</button> : null}
                  </div>
                );
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

export function LibraryReportsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [overdue, setOverdue] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest(withSchoolUrl('/library/overdue')),
      apiRequest(withSchoolUrl('/library/stats')),
    ]).then(([ovR, stR]) => {
      setLoading(false);
      setOverdue(ovR.data?.data || []);
      setStats(stR.ok ? stR.data?.data : null);
    });
  }, [withSchoolUrl]);

  return (
    <div className="part10-scope">
      <section className="greeting-banner"><div><h1>Library Reports</h1><p className="greeting-summary">Overdue books and collected fine totals.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={LIB_TABS} />
      {stats ? (
        <section className="stats-grid is-four-col">
          <article className="stat-card"><span className="stat-label">Total Copies</span><p className="stat-value">{stats.totalCopies ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Issued</span><p className="stat-value">{stats.issuedCopies ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Overdue</span><p className="stat-value">{stats.overdueCount ?? 0}</p></article>
          <article className="stat-card"><span className="stat-label">Fines Collected</span><p className="stat-value">{fmtMoney(stats.totalFinesCollected)}</p></article>
        </section>
      ) : null}
      <div className="panel-card">
        <div className="panel-header"><h2 className="panel-title">Overdue Loans</h2></div>
        <DataTable
          loading={loading}
          rows={overdue}
          emptyMessage="No overdue books right now."
          columns={[
            { key: 'book', label: 'Book', render: (i) => i.bookId?.title || 'Book' },
            { key: 'dueDate', label: 'Due Date', render: (i) => fmtDate(i.dueDate) },
            { key: 'fineAmount', label: 'Fine', render: (i) => fmtMoney(i.fineAmount) },
          ]}
        />
      </div>
    </div>
  );
}
