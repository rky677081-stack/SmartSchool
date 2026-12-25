import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../config/navigation';

const SCHOOL_KEY = 'smartschool_superadmin_part10_school';
export const SCHOOL_ID_REGEX = /^[A-Z0-9]{7}$/;

export function readStoredSchoolId() {
  try {
    const val = (sessionStorage.getItem(SCHOOL_KEY) || '').trim().toUpperCase();
    if (val && !SCHOOL_ID_REGEX.test(val)) {
      sessionStorage.removeItem(SCHOOL_KEY);
      return '';
    }
    return val;
  } catch {
    return '';
  }
}

export function useSchoolScope() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
  const isAdmin = isSuperAdmin || user?.role === ROLES.SCHOOL_ADMIN;
  const [schoolId, setSchoolIdState] = useState(() => (isSuperAdmin ? readStoredSchoolId() : ''));

  const setSchoolId = useCallback((val) => {
    const next = String(val || '').trim().toUpperCase();
    try {
      if (next) sessionStorage.setItem(SCHOOL_KEY, next);
      else sessionStorage.removeItem(SCHOOL_KEY);
    } catch { /* ignore */ }
    setSchoolIdState(next);
  }, []);

  const withSchoolUrl = useCallback((ep) => {
    if (isSuperAdmin && schoolId && !ep.includes('schoolId=')) {
      return `${ep}${ep.includes('?') ? '&' : '?'}schoolId=${encodeURIComponent(schoolId)}`;
    }
    return ep;
  }, [isSuperAdmin, schoolId]);

  const withSchoolBody = useCallback((body) => (
    isSuperAdmin && schoolId ? { ...body, schoolId } : body
  ), [isSuperAdmin, schoolId]);

  return { user, isSuperAdmin, isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody };
}

export function SchoolScopeBar({ schoolId, onApply }) {
  const { user } = useAuth();
  const [input, setInput] = useState(schoolId || '');
  const [schools, setSchools] = useState([]);

  useEffect(() => { setInput(schoolId || ''); }, [schoolId]);
  useEffect(() => {
    if (user?.role !== ROLES.SUPER_ADMIN) return;
    apiRequest('/schools').then((r) => {
      if (r.ok && Array.isArray(r.data?.data)) setSchools(r.data.data);
    });
  }, [user?.role]);

  if (user?.role !== ROLES.SUPER_ADMIN) return null;

  return (
    <div id="superAdminScopeMount">
      <div className="school-scope-bar">
        <strong>Super Admin School Scope:</strong>
        <input
          type="text"
          className="school-scope-input"
          maxLength={7}
          list="sharedSchoolCodes"
          placeholder="e.g. A7K2M9Q"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
        />
        <datalist id="sharedSchoolCodes">
          {schools.map((s) => (
            <option key={s.schoolId} value={s.schoolId}>{s.name} — {s.schoolId}</option>
          ))}
        </datalist>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(input.trim().toUpperCase())}>
          Apply
        </button>
        <span className="school-scope-hint">7-character School Code.</span>
      </div>
    </div>
  );
}
