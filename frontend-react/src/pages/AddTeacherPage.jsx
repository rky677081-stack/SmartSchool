import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/navigation';
import { FormField } from '../components/FormField';

const EMPTY_FORM = {
  schoolId: '',
  firstName: '',
  middleName: '',
  lastName: '',
  email: '',
  phone: '',
  gender: 'Male',
  dateOfBirth: '',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  employeeId: '',
  designation: 'Subject Teacher',
  department: '',
  qualification: '',
  specialization: '',
  experienceYears: '',
  joiningDate: new Date().toISOString().split('T')[0],
  employmentType: 'Full-Time',
  status: 'Active',
  salaryAmount: '',
  salaryCurrency: 'INR',
  salaryFrequency: 'Monthly',
};

function toDateInput(val) {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

export function AddTeacherPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [resume, setResume] = useState(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEditing) return;
    apiRequest(`/teachers/${encodeURIComponent(id)}`).then((res) => {
      setLoading(false);
      if (!res.ok || !res.data?.teacher) {
        setError(res.data?.message || 'Could not load staff record.');
        return;
      }
      const t = res.data.teacher;
      const next = { ...EMPTY_FORM };
      Object.keys(EMPTY_FORM).forEach((k) => {
        if (t[k] !== undefined && t[k] !== null) next[k] = String(t[k]);
      });
      next.dateOfBirth = toDateInput(t.dateOfBirth);
      next.joiningDate = toDateInput(t.joiningDate);
      if (t.salary) {
        next.salaryAmount = t.salary.amount ?? '';
        next.salaryCurrency = t.salary.currency || 'INR';
        next.salaryFrequency = t.salary.payFrequency || 'Monthly';
      }
      setForm(next);
    });
  }, [id, isEditing]);

  const set = (key) => (e) => setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (user?.role === ROLES.SUPER_ADMIN && !isEditing) {
      if (!/^[A-Z0-9]{7}$/.test(form.schoolId.trim().toUpperCase())) {
        setError('School ID must be a 7-character code (A-Z and 0-9).');
        return;
      }
    }

    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (k === 'schoolId' && (user?.role !== ROLES.SUPER_ADMIN || isEditing)) return;
      if (['salaryAmount', 'salaryCurrency', 'salaryFrequency'].includes(k)) return;
      if (v !== '' && v !== null && v !== undefined) {
        fd.append(k, k === 'schoolId' ? String(v).trim().toUpperCase() : String(v).trim());
      }
    });
    if (form.salaryAmount !== '') {
      fd.append('salary', JSON.stringify({
        amount: Number(form.salaryAmount),
        currency: form.salaryCurrency || 'INR',
        payFrequency: form.salaryFrequency || 'Monthly',
      }));
    }
    if (profilePhoto) fd.append('profilePhoto', profilePhoto);
    if (resume) fd.append('resume', resume);

    setSaving(true);
    const res = await apiRequest(isEditing ? `/teachers/${encodeURIComponent(id)}` : '/teachers', {
      method: isEditing ? 'PUT' : 'POST',
      body: fd,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.data?.message || 'Failed to save staff record.');
      return;
    }

    const savedId = res.data?.teacher?.id || res.data?.teacher?._id || id;
    showToast(isEditing ? 'Staff Updated' : 'Staff Added', res.data?.message || 'Saved successfully.', 'success');
    navigate(savedId ? `/teachers/${savedId}` : '/teachers');
  };

  if (loading) return <div className="panel-card"><div className="panel-body">Loading staff record...</div></div>;

  return (
    <div className="teachers-scope students-scope">
      <section className="greeting-banner">
        <div>
          <h1>{isEditing ? 'Edit Staff Member' : 'Add Teacher / Staff'}</h1>
          <p className="greeting-summary">Fields marked with * are required.</p>
        </div>
        <Link to={isEditing ? `/teachers/${id}` : '/teachers'} className="btn btn-secondary btn-sm">&larr; Back</Link>
      </section>

      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}

      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <h2 className="panel-title mb-3">Personal &amp; Contact Information</h2>
          <div className="bento-grid" style={{ marginBottom: '1rem' }}>
            {user?.role === ROLES.SUPER_ADMIN && !isEditing ? (
              <div className="col-span-4"><FormField id="schoolId" label="School ID (7-char code)" value={form.schoolId} onChange={set('schoolId')} placeholder="e.g. A7K2M9Q" required /></div>
            ) : null}
            <div className="col-span-4"><FormField id="firstName" label="First Name" value={form.firstName} onChange={set('firstName')} required /></div>
            <div className="col-span-4"><FormField id="middleName" label="Middle Name" value={form.middleName} onChange={set('middleName')} /></div>
            <div className="col-span-4"><FormField id="lastName" label="Last Name" value={form.lastName} onChange={set('lastName')} required /></div>
            <div className="col-span-4"><FormField id="email" label="Email" type="email" value={form.email} onChange={set('email')} required /></div>
            <div className="col-span-4"><FormField id="phone" label="Phone" value={form.phone} onChange={set('phone')} required /></div>
            <div className="col-span-4">
              <FormField
                id="gender"
                label="Gender"
                value={form.gender}
                onChange={set('gender')}
                options={[
                  { value: 'Male', label: 'Male' },
                  { value: 'Female', label: 'Female' },
                  { value: 'Other', label: 'Other' },
                  { value: 'Prefer not to say', label: 'Prefer not to say' },
                ]}
              />
            </div>
            <div className="col-span-4"><FormField id="dateOfBirth" label="Date of Birth" type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} /></div>
            <div className="col-span-4"><FormField id="address" label="Address" value={form.address} onChange={set('address')} /></div>
            <div className="col-span-4"><FormField id="city" label="City" value={form.city} onChange={set('city')} /></div>
          </div>

          <h2 className="panel-title mb-3">Employment Details</h2>
          <div className="bento-grid" style={{ marginBottom: '1rem' }}>
            <div className="col-span-4"><FormField id="employeeId" label="Employee ID" value={form.employeeId} onChange={set('employeeId')} required disabled={isEditing} /></div>
            <div className="col-span-4">
              <FormField
                id="designation"
                label="Designation"
                value={form.designation}
                onChange={set('designation')}
                required
                options={[
                  'Principal', 'Vice Principal', 'Subject Teacher', 'Class Teacher',
                  'Accountant', 'Librarian', 'Receptionist', 'Administrative Staff', 'Support Staff',
                ].map((d) => ({ value: d, label: d }))}
              />
            </div>
            <div className="col-span-4"><FormField id="department" label="Department" value={form.department} onChange={set('department')} required /></div>
            <div className="col-span-4"><FormField id="qualification" label="Qualification" value={form.qualification} onChange={set('qualification')} required /></div>
            <div className="col-span-4"><FormField id="specialization" label="Specialization" value={form.specialization} onChange={set('specialization')} /></div>
            <div className="col-span-4"><FormField id="experienceYears" label="Experience (Years)" type="number" value={form.experienceYears} onChange={set('experienceYears')} /></div>
            <div className="col-span-4"><FormField id="joiningDate" label="Joining Date" type="date" value={form.joiningDate} onChange={set('joiningDate')} required /></div>
            <div className="col-span-4">
              <FormField
                id="employmentType"
                label="Employment Type"
                value={form.employmentType}
                onChange={set('employmentType')}
                options={['Full-Time', 'Part-Time', 'Contract', 'Visiting', 'Probation'].map((x) => ({ value: x, label: x }))}
              />
            </div>
            <div className="col-span-4">
              <FormField
                id="status"
                label="Status"
                value={form.status}
                onChange={set('status')}
                options={['Active', 'On Leave', 'Inactive'].map((x) => ({ value: x, label: x }))}
              />
            </div>
          </div>

          <h2 className="panel-title mb-3">Salary (Restricted to Admins) &amp; Files</h2>
          <div className="bento-grid">
            <div className="col-span-4"><FormField id="salaryAmount" label="Salary Amount" type="number" value={form.salaryAmount} onChange={set('salaryAmount')} /></div>
            <div className="col-span-4"><FormField id="salaryCurrency" label="Currency" value={form.salaryCurrency} onChange={set('salaryCurrency')} /></div>
            <div className="col-span-4">
              <FormField
                id="salaryFrequency"
                label="Pay Frequency"
                value={form.salaryFrequency}
                onChange={set('salaryFrequency')}
                options={['Monthly', 'Annual', 'Hourly'].map((x) => ({ value: x, label: x }))}
              />
            </div>
            <div className="col-span-6">
              <label className="form-label" htmlFor="profilePhoto">Profile Photo (JPG/PNG/WebP, max 2 MB)</label>
              <input id="profilePhoto" type="file" className="form-control" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProfilePhoto(e.target.files?.[0] || null)} />
            </div>
            <div className="col-span-6">
              <label className="form-label" htmlFor="resume">Resume (PDF/Image, max 5 MB)</label>
              <input id="resume" type="file" className="form-control" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setResume(e.target.files?.[0] || null)} />
            </div>
          </div>

          <div className="mt-4" style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Staff Member'}
            </button>
            <Link to={isEditing ? `/teachers/${id}` : '/teachers'} className="btn btn-secondary">Cancel</Link>
          </div>
        </div>
      </form>
    </div>
  );
}
