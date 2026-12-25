import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const FEE_TABS = [
  { to: '/fees', label: 'Overview' },
  { to: '/fees/categories', label: 'Categories' },
  { to: '/fees/structures', label: 'Structures' },
  { to: '/fees/assignments', label: 'Assignments' },
  { to: '/fees/invoices', label: 'Invoices' },
  { to: '/fees/payments', label: 'Payments' },
  { to: '/fees/concessions', label: 'Concessions' },
  { to: '/fees/reports', label: 'Reports' },
];

const fmtMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');

export function FeesDashboardPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [dash, setDash] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiRequest(withSchoolUrl('/fees/dashboard')).then((r) => {
      setLoading(false);
      if (!r.ok) { setError(r.data?.message || 'Select a 7-character school code to view fees.'); setDash(null); return; }
      setDash(r.data?.dashboard || null);
    });
  }, [withSchoolUrl]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fees Management</h1><p className="greeting-summary">Billed, collected, outstanding, and overdue balances (&#8377;, en-IN).</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}
      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Total Billed</span><p className="stat-value">{loading ? '...' : fmtMoney(dash?.totalBilledAmount)}</p></article>
        <article className="stat-card"><span className="stat-label">Collected</span><p className="stat-value">{loading ? '...' : fmtMoney(dash?.totalAmountCollected)}</p></article>
        <article className="stat-card"><span className="stat-label">Outstanding</span><p className="stat-value">{loading ? '...' : fmtMoney(dash?.totalOutstandingAmount)}</p></article>
        <article className="stat-card"><span className="stat-label">Overdue</span><p className="stat-value">{loading ? '...' : fmtMoney(dash?.overdueAmount)}</p></article>
      </section>
      <div className="panel-card">
        <div className="panel-header"><h2 className="panel-title">Recent Payments</h2></div>
        <DataTable
          loading={loading}
          rows={dash?.recentPayments || []}
          emptyMessage="No fee payments recorded yet."
          columns={[
            { key: 'receiptNumber', label: 'Receipt #' },
            { key: 'student', label: 'Student', render: (p) => p.studentId ? `${p.studentId.firstName || ''} ${p.studentId.lastName || ''}`.trim() : '—' },
            { key: 'amount', label: 'Amount', render: (p) => fmtMoney(p.amount) },
            { key: 'paymentMethod', label: 'Method' },
            { key: 'date', label: 'Date', render: (p) => fmtDate(p.paymentDate) },
            { key: 'receipt', label: 'Receipt', render: (p) => <Link to={`/fees/receipts/${p.id || p._id}`} className="btn btn-ghost btn-sm">View</Link> },
          ]}
        />
      </div>
    </div>
  );
}

export function FeeCategoriesPage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', description: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const r = await apiRequest(withSchoolUrl('/fee-categories?limit=100'));
    setLoading(false);
    setRows(r.data?.categories || r.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    const r = await apiRequest('/fee-categories', { method: 'POST', body: withSchoolBody(form) });
    if (r.ok) { showToast('Created', 'Fee category added.', 'success'); setModalOpen(false); setForm({ name: '', description: '' }); load(); }
    else showToast('Error', r.data?.message || 'Failed.', 'error');
  };

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fee Categories</h1></div><button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Add Category</button></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card"><DataTable loading={loading} rows={rows} emptyMessage="No fee categories yet." columns={[{ key: 'name', label: 'Name', render: (r) => <strong>{r.name}</strong> }, { key: 'description', label: 'Description', render: (r) => r.description || '—' }, { key: 'isActive', label: 'Status', render: (r) => <span className={`badge badge-${r.isActive !== false ? 'success' : 'neutral'}`}>{r.isActive !== false ? 'Active' : 'Inactive'}</span> }]} /></div>
      <Modal isOpen={modalOpen} title="Add Fee Category" onClose={() => setModalOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="fcForm" className="btn btn-primary">Create</button></>}>
        <form id="fcForm" onSubmit={create}>
          <FormField id="fcName" label="Name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="fcDesc" label="Description" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
        </form>
      </Modal>
    </div>
  );
}

export function FeeStructuresPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/fee-structures?limit=100')).then((r) => {
      setLoading(false);
      setRows(r.data?.structures || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fee Structures</h1><p className="greeting-summary">Configured fee plans by class and session.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card"><DataTable loading={loading} rows={rows} emptyMessage="No fee structures configured yet." columns={[{ key: 'name', label: 'Structure', render: (r) => <strong>{r.name || 'Fee Structure'}</strong> }, { key: 'class', label: 'Class', render: (r) => r.classId?.name || '—' }, { key: 'totalAmount', label: 'Total', render: (r) => fmtMoney(r.totalAmount) }, { key: 'frequency', label: 'Frequency', render: (r) => r.frequency || '—' }]} /></div>
    </div>
  );
}

export function StudentFeeAssignmentsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/student-fee-assignments?limit=100')).then((r) => {
      setLoading(false);
      setRows(r.data?.assignments || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Student Fee Assignments</h1></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card"><DataTable loading={loading} rows={rows} emptyMessage="No student fee assignments yet." columns={[{ key: 'student', label: 'Student', render: (a) => a.studentId ? `${a.studentId.firstName || ''} ${a.studentId.lastName || ''}`.trim() : '—' }, { key: 'structure', label: 'Fee Structure', render: (a) => a.feeStructureId?.name || '—' }, { key: 'status', label: 'Status' }]} /></div>
    </div>
  );
}

export function FeeInvoicesPage() {
  const [searchParams] = useSearchParams();
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = status ? `?status=${encodeURIComponent(status)}&limit=100` : '?limit=100';
    const r = await apiRequest(withSchoolUrl(`/fee-invoices${qs}`));
    setLoading(false);
    setRows(r.data?.invoices || r.data?.data || []);
  }, [status, withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner">
        <div><h1>Fee Invoices</h1><p className="greeting-summary">Track paid, unpaid, partially paid, and overdue invoices.</p></div>
        <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="Unpaid">Unpaid</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Paid">Paid</option>
          <option value="Overdue">Overdue</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No invoices match your filter."
          columns={[
            { key: 'invoiceNumber', label: 'Invoice #', render: (i) => <strong>{i.invoiceNumber}</strong> },
            { key: 'student', label: 'Student', render: (i) => i.studentId ? `${i.studentId.firstName || ''} ${i.studentId.lastName || ''}`.trim() : '—' },
            { key: 'totalAmount', label: 'Total', render: (i) => fmtMoney(i.totalAmount) },
            { key: 'amountPaid', label: 'Paid', render: (i) => fmtMoney(i.amountPaid) },
            { key: 'balanceAmount', label: 'Balance', render: (i) => fmtMoney(i.balanceAmount) },
            { key: 'dueDate', label: 'Due Date', render: (i) => fmtDate(i.dueDate) },
            { key: 'status', label: 'Status', render: (i) => <span className={`badge badge-${i.status === 'Paid' ? 'success' : i.status === 'Overdue' ? 'danger' : 'warning'}`}>{i.status}</span> },
          ]}
        />
      </div>
    </div>
  );
}

export function FeePaymentsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/fee-payments?limit=100')).then((r) => {
      setLoading(false);
      setRows(r.data?.payments || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fee Payments</h1><p className="greeting-summary">Recorded payment history and receipts.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No payments recorded yet."
          columns={[
            { key: 'receiptNumber', label: 'Receipt #', render: (p) => <strong>{p.receiptNumber}</strong> },
            { key: 'student', label: 'Student', render: (p) => p.studentId ? `${p.studentId.firstName || ''} ${p.studentId.lastName || ''}`.trim() : '—' },
            { key: 'amount', label: 'Amount', render: (p) => fmtMoney(p.amount) },
            { key: 'paymentMethod', label: 'Method' },
            { key: 'paymentDate', label: 'Date', render: (p) => fmtDate(p.paymentDate) },
            { key: 'receipt', label: 'Receipt', render: (p) => <Link to={`/fees/receipts/${p.id || p._id}`} className="btn btn-secondary btn-sm">Open</Link> },
          ]}
        />
      </div>
    </div>
  );
}

export function FeeReceiptPage() {
  const { id } = useParams();
  const { withSchoolUrl } = useSchoolScope();
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest(withSchoolUrl(`/fee-payments/${encodeURIComponent(id)}`)).then((r) => {
      setLoading(false);
      setPayment(r.data?.payment || r.data?.data || null);
    });
  }, [id, withSchoolUrl]);

  if (loading) return <div className="panel-card"><div className="panel-body">Loading receipt...</div></div>;
  if (!payment) return <div className="error-state-box">Payment receipt not found.</div>;

  return (
    <div className="fees-scope">
      <section className="greeting-banner">
        <div><h1>Payment Receipt</h1><p className="greeting-summary">Receipt #{payment.receiptNumber}</p></div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>Print Receipt</button>
      </section>
      <div className="panel-card">
        <div className="panel-body">
          <div className="detail-grid">
            <div className="detail-item"><span className="detail-label">Receipt #</span><span className="detail-value">{payment.receiptNumber}</span></div>
            <div className="detail-item"><span className="detail-label">Transaction Ref</span><span className="detail-value">{payment.transactionReference}</span></div>
            <div className="detail-item"><span className="detail-label">Amount Paid</span><span className="detail-value">{fmtMoney(payment.amount)}</span></div>
            <div className="detail-item"><span className="detail-label">Method</span><span className="detail-value">{payment.paymentMethod}</span></div>
            <div className="detail-item"><span className="detail-label">Payment Date</span><span className="detail-value">{fmtDate(payment.paymentDate)}</span></div>
            <div className="detail-item"><span className="detail-label">Remaining Balance</span><span className="detail-value">{fmtMoney(payment.remainingBalance)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FeeConcessionsPage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await apiRequest(withSchoolUrl('/fee-concessions?limit=100'));
    setLoading(false);
    setRows(r.data?.concessions || r.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const act = async (id, action) => {
    const r = await apiRequest(withSchoolUrl(`/fee-concessions/${encodeURIComponent(id)}/${action}`), { method: 'PATCH' });
    if (r.ok) { showToast('Updated', `Concession ${action}d.`, 'success'); load(); }
    else showToast('Error', r.data?.message || 'Failed.', 'error');
  };

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fee Concessions</h1></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No concessions found."
          columns={[
            { key: 'student', label: 'Student', render: (c) => c.studentId ? `${c.studentId.firstName || ''} ${c.studentId.lastName || ''}`.trim() : '—' },
            { key: 'reason', label: 'Reason' },
            { key: 'amount', label: 'Requested', render: (c) => c.concessionType === 'percentage' ? `${c.value}%` : fmtMoney(c.value) },
            { key: 'status', label: 'Status' },
            { key: 'actions', label: 'Actions', render: (c) => c.status === 'pending' ? <div style={{ display: 'flex', gap: '0.35rem' }}><button type="button" className="btn btn-primary btn-sm" onClick={() => act(c.id || c._id, 'approve')}>Approve</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => act(c.id || c._id, 'reject')}>Reject</button></div> : '—' },
          ]}
        />
      </div>
    </div>
  );
}

export function FeeReportsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [collection, setCollection] = useState(null);
  const [overdue, setOverdue] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest(withSchoolUrl('/fees/reports/collection')),
      apiRequest(withSchoolUrl('/fees/reports/overdue')),
    ]).then(([cR, oR]) => {
      setLoading(false);
      setCollection(cR.ok ? cR.data : null);
      setOverdue(oR.data?.invoices || oR.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="fees-scope">
      <section className="greeting-banner"><div><h1>Fee Reports</h1><p className="greeting-summary">Collection and overdue summary (&#8377;, en-IN).</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={FEE_TABS} />
      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Total Collected</span><p className="stat-value">{loading ? '...' : fmtMoney(collection?.totalCollected)}</p></article>
        <article className="stat-card"><span className="stat-label">Payment Count</span><p className="stat-value">{loading ? '...' : collection?.count ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Overdue Invoices</span><p className="stat-value">{loading ? '...' : overdue.length}</p></article>
      </section>
      <div className="panel-card">
        <div className="panel-header"><h2 className="panel-title">Overdue Invoices</h2></div>
        <DataTable
          loading={loading}
          rows={overdue}
          emptyMessage="No overdue invoices."
          columns={[
            { key: 'invoiceNumber', label: 'Invoice #' },
            { key: 'balanceAmount', label: 'Balance', render: (i) => fmtMoney(i.balanceAmount) },
            { key: 'dueDate', label: 'Due Date', render: (i) => fmtDate(i.dueDate) },
          ]}
        />
      </div>
    </div>
  );
}
