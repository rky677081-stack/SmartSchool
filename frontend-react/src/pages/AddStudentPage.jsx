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
  dateOfBirth: '',
  gender: 'Male',
  bloodGroup: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  parentName: '',
  parentEmail: '',
  parentPhone: '',
  guardianRelationship: 'Father',
  admissionNumber: '',
  admissionDate: new Date().toISOString().split('T')[0],
  academicSession: '2026-2027',
  classId: '',
  sectionId: '',
  rollNumber: '',
  status: 'Active',
};

function toDateInput(val) {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

export function AddStudentPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [birthCertificate, setBirthCertificate] = useState(null);
  const [previousSchoolCertificate, setPreviousSchoolCertificate] = useState(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEditing) return;
    apiRequest(`/students/${encodeURIComponent(id)}`).then((res) => {
      setLoading(false);
      if (!res.ok || !res.data?.student) {
        setError(res.data?.message || 'Could not load student record.');
        return;
      }
      const s = res.data.student;
      const next = { ...EMPTY_FORM };
      Object.keys(EMPTY_FORM).forEach((k) => {
        if (s[k] !== undefined && s[k] !== null) next[k] = String(s[k]);
      });
      next.dateOfBirth = toDateInput(s.dateOfBirth);
      next.admissionDate = toDateInput(s.admissionDate);
      setForm(next);
    });
  }, [id, isEditing]);

  const set = (key) => (e) => setForm((p) => ({ ...p, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (user?.role === ROLES.SUPER_ADMIN && !isEditing) {
      const code = form.schoolId.trim().toUpperCase();
      if (!/^[A-Z0-9]{7}$/.test(code)) {
        setError('School ID must be a 7-character code (A-Z and 0-9).');
        return;
      }
    }

    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (k === 'schoolId' && (user?.role !== ROLES.SUPER_ADMIN || isEditing)) return;
      if (v !== '' && v !== null && v !== undefined) {
        fd.append(k, k === 'schoolId' ? String(v).trim().toUpperCase() : String(v).trim());
      }
    });
    if (profilePhoto) fd.append('profilePhoto', profilePhoto);
    if (birthCertificate) fd.append('birthCertificate', birthCertificate);
    if (previousSchoolCertificate) fd.append('previousSchoolCertificate', previousSchoolCertificate);

    setSaving(true);
    const res = await apiRequest(isEditing ? `/students/${encodeURIComponent(id)}` : '/students', {
      method: isEditing ? 'PUT' : 'POST',
      body: fd,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.data?.message || 'Failed to save student record.');
      return;
    }

    const savedId = res.data?.student?.id || res.data?.student?._id || id;
    showToast(isEditing ? 'Student Updated' : 'Student Admitted', res.data?.message || 'Saved successfully.', 'success');
    navigate(savedId ? `/students/${savedId}` : '/students');
  };

  if (loading) return <div className="panel-card"><div className="panel-body">Loading student record...</div></div>;

  return (
    <div className="students-scope">
      <section className="greeting-banner">
        <div>
          <h1>{isEditing ? 'Edit Student' : 'Add Student Admission'}</h1>
          <p className="greeting-summary">Fields marked with * are required.</p>
        </div>
        <Link to={isEditing ? `/students/${id}` : '/students'} className="btn btn-secondary btn-sm">&larr; Back</Link>
      </section>

      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}

      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <h2 className="panel-title mb-3">Personal Information</h2>
          <div className="bento-grid" style={{ marginBottom: '1rem' }}>
            {user?.role === ROLES.SUPER_ADMIN && !isEditing ? (
              <div className="col-span-4"><FormField id="schoolId" label="School ID (7-char code)" value={form.schoolId} onChange={set('schoolId')} placeholder="e.g. A7K2M9Q" required /></div>
            ) : null}
            <div className="col-span-4"><FormField id="firstName" label="First Name" value={form.firstName} onChange={set('firstName')} required /></div>
            <div className="col-span-4"><FormField id="middleName" label="Middle Name" value={form.middleName} onChange={set('middleName')} /></div>
            <div className="col-span-4"><FormField id="lastName" label="Last Name" value={form.lastName} onChange={set('lastName')} required /></div>
            <div className="col-span-4"><FormField id="dateOfBirth" label="Date of Birth" type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} required /></div>
            <div className="col-span-4">
              <FormField
                id="gender"
                label="Gender"
                value={form.gender}
                onChange={set('gender')}
                required
                options={[
                  { value: 'Male', label: 'Male' },
                  { value: 'Female', label: 'Female' },
                  { value: 'Other', label: 'Other' },
                  { value: 'Prefer not to say', label: 'Prefer not to say' },
                ]}
              />
            </div>
            <div className="col-span-4"><FormField id="bloodGroup" label="Blood Group" value={form.bloodGroup} onChange={set('bloodGroup')} placeholder="e.g. O+" /></div>
            <div className="col-span-4"><FormField id="email" label="Student Email" type="email" value={form.email} onChange={set('email')} /></div>
            <div className="col-span-4"><FormField id="phone" label="Phone" value={form.phone} onChange={set('phone')} /></div>
            <div className="col-span-4"><FormField id="address" label="Address" value={form.address} onChange={set('address')} /></div>
            <div className="col-span-4"><FormField id="city" label="City" value={form.city} onChange={set('city')} /></div>
            <div className="col-span-4"><FormField id="state" label="State" value={form.state} onChange={set('state')} /></div>
            <div className="col-span-4"><FormField id="postalCode" label="Postal Code" value={form.postalCode} onChange={set('postalCode')} /></div>
          </div>

          <h2 className="panel-title mb-3">Parent / Guardian Information</h2>
          <div className="bento-grid" style={{ marginBottom: '1rem' }}>
            <div className="col-span-4"><FormField id="parentName" label="Parent Name" value={form.parentName} onChange={set('parentName')} required /></div>
            <div className="col-span-4"><FormField id="parentEmail" label="Parent Email" type="email" value={form.parentEmail} onChange={set('parentEmail')} required /></div>
            <div className="col-span-4"><FormField id="parentPhone" label="Parent Phone" value={form.parentPhone} onChange={set('parentPhone')} required /></div>
            <div className="col-span-4">
              <FormField
                id="guardianRelationship"
                label="Relationship"
                value={form.guardianRelationship}
                onChange={set('guardianRelationship')}
                options={[
                  { value: 'Father', label: 'Father' },
                  { value: 'Mother', label: 'Mother' },
                  { value: 'Guardian', label: 'Guardian' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
            </div>
          </div>

          <h2 className="panel-title mb-3">Academic Information</h2>
          <div className="bento-grid" style={{ marginBottom: '1rem' }}>
            <div className="col-span-4"><FormField id="admissionNumber" label="Admission Number" value={form.admissionNumber} onChange={set('admissionNumber')} required disabled={isEditing} /></div>
            <div className="col-span-4"><FormField id="admissionDate" label="Admission Date" type="date" value={form.admissionDate} onChange={set('admissionDate')} required /></div>
            <div className="col-span-4"><FormField id="academicSession" label="Academic Session" value={form.academicSession} onChange={set('academicSession')} placeholder="2026-2027" required /></div>
            <div className="col-span-4">
              <FormField
                id="classId"
                label="Class"
                value={form.classId}
                onChange={set('classId')}
                required
                options={[
                  { value: '', label: 'Select class' },
                  ...Array.from({ length: 12 }, (_, idx) => ({
                    value: `Class ${idx + 1}`,
                    label: `Class ${idx + 1}`,
                  })),
                ]}
              />
            </div>
            <div className="col-span-4"><FormField id="sectionId" label="Section" value={form.sectionId} onChange={set('sectionId')} placeholder="e.g. A" required /></div>
            <div className="col-span-4"><FormField id="rollNumber" label="Roll Number" value={form.rollNumber} onChange={set('rollNumber')} /></div>
            <div className="col-span-4">
              <FormField
                id="status"
                label="Status"
                value={form.status}
                onChange={set('status')}
                options={[
                  { value: 'Active', label: 'Active' },
                  { value: 'Inactive', label: 'Inactive' },
                  { value: 'Transferred', label: 'Transferred' },
                  { value: 'Graduated', label: 'Graduated' },
                  { value: 'Suspended', label: 'Suspended' },
                ]}
              />
            </div>
          </div>

          <h2 className="panel-title mb-3">Documents (Optional)</h2>
          <div className="bento-grid">
            <div className="col-span-4">
              <label className="form-label" htmlFor="profilePhoto">Student Photo (JPG/PNG/WebP, max 2 MB)</label>
              <input id="profilePhoto" type="file" className="form-control" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProfilePhoto(e.target.files?.[0] || null)} />
            </div>
            <div className="col-span-4">
              <label className="form-label" htmlFor="birthCertificate">Birth Certificate (PDF/Image, max 5 MB)</label>
              <input id="birthCertificate" type="file" className="form-control" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setBirthCertificate(e.target.files?.[0] || null)} />
            </div>
            <div className="col-span-4">
              <label className="form-label" htmlFor="previousSchoolCertificate">Previous School Cert (PDF/Image, max 5 MB)</label>
              <input id="previousSchoolCertificate" type="file" className="form-control" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setPreviousSchoolCertificate(e.target.files?.[0] || null)} />
            </div>
          </div>

          <div className="mt-4" style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Admit Student'}
            </button>
            <Link to={isEditing ? `/students/${id}` : '/students'} className="btn btn-secondary">Cancel</Link>
          </div>
        </div>
      </form>
    </div>
  );
}
