import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/style.css';
import './styles/dashboard.css';
import './styles/dashboard-redesign.css';
import './styles/login.css';
import './styles/signup.css';
import './styles/students.css';
import './styles/teachers.css';
import './styles/academic.css';
import './styles/attendance.css';
import './styles/exams.css';
import './styles/fees.css';
import './styles/part10.css';
import './styles/portals.css';
import './styles/glass-theme.css';
import App from './App';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
