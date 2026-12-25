import { useMemo, useState } from 'react';

function toLocalDateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatShortDate(dateKey) {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function CalendarCard({ exams = [], notices = [] }) {
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedKey, setSelectedKey] = useState(() => toLocalDateKey(new Date()));

  const eventsMap = useMemo(() => {
    const map = {};
    const add = (key, item) => {
      if (!key) return;
      if (!map[key]) map[key] = [];
      map[key].push(item);
    };
    exams.forEach((ex) => {
      const startKey = toLocalDateKey(ex.startDate);
      const endKey = toLocalDateKey(ex.endDate);
      add(startKey, {
        kind: 'exam',
        title: `${ex.name} (starts)`,
        subtitle: `${ex.examType || 'Exam'} • ${ex.status || 'scheduled'}`,
      });
      if (endKey && endKey !== startKey) {
        add(endKey, {
          kind: 'exam',
          title: `${ex.name} (ends)`,
          subtitle: `${ex.examType || 'Exam'} • ${ex.status || 'scheduled'}`,
        });
      }
    });
    notices.forEach((n) => {
      add(toLocalDateKey(n.publishedAt || n.createdAt), {
        kind: 'event',
        title: n.title || 'School Notice',
        subtitle: n.notificationType || 'Announcement',
      });
    });
    return map;
  }, [exams, notices]);

  const todayKey = toLocalDateKey(new Date());
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();

  const cells = [];
  for (let i = startWeekday - 1; i >= 0; i -= 1) {
    cells.push({ date: new Date(year, month - 1, prevMonthDays - i), outside: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ date: new Date(year, month, day), outside: false });
  }
  while (cells.length % 7 !== 0) {
    cells.push({
      date: new Date(year, month + 1, cells.length - startWeekday - daysInMonth + 1),
      outside: true,
    });
  }

  const dayEvents = eventsMap[selectedKey] || [];
  const monthLabel = firstDay.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="panel-card col-span-6">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Calendar</h2>
          <p className="panel-subtitle">Examinations &amp; notices from database</p>
        </div>
        <div className="calendar-controls">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous month"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
          >
            &lsaquo;
          </button>
          <span className="calendar-month-label">{monthLabel}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next month"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
          >
            &rsaquo;
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setCursor(new Date());
              setSelectedKey(todayKey);
            }}
          >
            Today
          </button>
        </div>
      </div>

      <div className="panel-body">
        <div className="calendar-weekdays" aria-hidden="true">
          <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
        </div>
        <div className="calendar-grid" role="grid" aria-label="Monthly exams and notices calendar">
          {cells.map(({ date, outside }) => {
            const key = toLocalDateKey(date);
            const events = eventsMap[key] || [];
            const kinds = [...new Set(events.map((e) => e.kind))].slice(0, 2);
            const cls = [
              'cal-day',
              outside ? 'is-outside' : '',
              key === todayKey ? 'is-today' : '',
              key === selectedKey ? 'is-selected' : '',
            ].filter(Boolean).join(' ');
            return (
              <button
                key={key}
                type="button"
                className={cls}
                aria-label={`${date.toDateString()}${events.length ? `, ${events.length} items` : ''}`}
                aria-pressed={key === selectedKey}
                onClick={() => setSelectedKey(key)}
              >
                <span>{date.getDate()}</span>
                <span className="cal-dots" aria-hidden="true">
                  {kinds.map((k) => <i key={k} className={`cal-dot is-${k}`} />)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="calendar-legend" aria-hidden="true">
          <span><i className="cal-dot is-exam" />Exam</span>
          <span><i className="cal-dot is-event" />Notice / Event</span>
        </div>

        <div className="calendar-day-events">
          {!dayEvents.length ? (
            <div className="empty-state" style={{ padding: '0.55rem' }}>
              No exams or notices on {formatShortDate(selectedKey)}.
            </div>
          ) : (
            dayEvents.map((ev, idx) => (
              <div key={`${selectedKey}-${idx}`} className="cal-event-row">
                <i className={`cal-dot is-${ev.kind}`} style={{ marginTop: '6px', flexShrink: 0 }} aria-hidden="true" />
                <div>
                  <strong>{ev.title}</strong>
                  <small>{ev.subtitle} &bull; {formatShortDate(selectedKey)}</small>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
