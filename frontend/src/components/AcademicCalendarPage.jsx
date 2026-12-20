import { useMemo, useState } from "react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat("en-PH", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, month, 1, 12))),
);

function manilaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function dateParts(value) {
  return value.split("-").map(Number);
}

function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDate(value, options) {
  const [year, month, day] = dateParts(value);
  return new Intl.DateTimeFormat("en-PH", { ...options, timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export default function AcademicCalendarPage({ items = [] }) {
  const today = manilaToday();
  const [todayYear, todayMonth, todayDay] = dateParts(today);
  const [display, setDisplay] = useState(() => ({ year: todayYear, month: todayMonth - 1 }));
  const [selectedDate, setSelectedDate] = useState(today);

  const calendarItems = useMemo(() => items
    .filter((item) => item?.start && item?.end && item.start <= item.end)
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start)), [items]);

  const daysInMonth = new Date(display.year, display.month + 1, 0).getDate();
  const firstWeekday = new Date(display.year, display.month, 1).getDay();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const days = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });
  const monthStart = dateKey(display.year, display.month, 1);
  const monthEnd = dateKey(display.year, display.month, daysInMonth);
  const monthEventCount = calendarItems.filter((item) => item.start <= monthEnd && item.end >= monthStart).length;
  const selectedEvents = calendarItems.filter((item) => item.start <= selectedDate && item.end >= selectedDate);
  const upcomingEvents = calendarItems.filter((item) => item.start > selectedDate).slice(0, 3);
  const [selectedYear, selectedMonth] = dateParts(selectedDate);

  const yearsInData = calendarItems.flatMap((item) => [Number(item.start.slice(0, 4)), Number(item.end.slice(0, 4))]);
  const yearRange = [...yearsInData, todayYear, display.year];
  const minYear = Math.min(...yearRange) - 3;
  const maxYear = Math.max(...yearRange) + 3;
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, index) => minYear + index);

  const moveTo = (year, month) => {
    const nextMonth = new Date(year, month, 1);
    const nextYear = nextMonth.getFullYear();
    const nextMonthIndex = nextMonth.getMonth();
    const maxDay = new Date(nextYear, nextMonthIndex + 1, 0).getDate();
    setDisplay({ year: nextYear, month: nextMonthIndex });
    setSelectedDate((current) => dateKey(nextYear, nextMonthIndex, Math.min(dateParts(current)[2], maxDay)));
  };

  const selectDate = (value) => {
    const [year, month] = dateParts(value);
    setSelectedDate(value);
    setDisplay({ year, month: month - 1 });
  };

  const eventCountFor = (day) => {
    const value = dateKey(display.year, display.month, day);
    return calendarItems.filter((item) => item.start <= value && item.end >= value).length;
  };

  return (
    <section className="academic-calendar-page" aria-labelledby="academic-calendar-title">
      <header className="academic-calendar-intro">
        <p className="academic-calendar-kicker">STUDENT TOOLS <span>/</span> CALENDAR</p>
        <h2 id="academic-calendar-title">Academic calendar</h2>
        <p>See important term dates, select a day, and plan what’s coming up.</p>
      </header>

      <div className="academic-calendar-layout">
        <section className="academic-month-card" aria-label="Calendar month view">
          <div className="academic-calendar-toolbar">
            <div className="academic-calendar-selects">
              <label>
                <span className="sr-only">Month</span>
                <select
                  aria-label="Month"
                  value={display.month}
                  onChange={(event) => moveTo(display.year, Number(event.target.value))}
                >
                  {MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Year</span>
                <select
                  aria-label="Year"
                  value={display.year}
                  onChange={(event) => moveTo(Number(event.target.value), display.month)}
                >
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
            </div>
            <div className="academic-calendar-navigation" role="group" aria-label="Change month">
              <button type="button" aria-label="Previous month" onClick={() => moveTo(display.year, display.month - 1)}>‹</button>
              <button className="academic-calendar-today" type="button" onClick={() => selectDate(today)}>Today</button>
              <button type="button" aria-label="Next month" onClick={() => moveTo(display.year, display.month + 1)}>›</button>
            </div>
          </div>

          <div className="academic-month-summary">
            <h3>{MONTHS[display.month]} {display.year}</h3>
            <span>{monthEventCount} {monthEventCount === 1 ? "academic date" : "academic dates"}</span>
          </div>

          <div className="academic-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="academic-calendar-days" role="group" aria-label={`${MONTHS[display.month]} ${display.year}`}>
            {days.map((day, index) => {
              if (!day) return <span className="academic-calendar-blank" aria-hidden="true" key={`blank-${index}`} />;
              const value = dateKey(display.year, display.month, day);
              const eventCount = eventCountFor(day);
              const isToday = value === today;
              return (
                <button
                  className={`academic-calendar-day${value === selectedDate ? " selected" : ""}${isToday ? " today" : ""}${eventCount ? " has-events" : ""}`}
                  type="button"
                  key={value}
                  aria-label={`${formatDate(value, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${isToday ? ", today" : ""}${eventCount ? `, ${eventCount} academic ${eventCount === 1 ? "event" : "events"}` : ""}`}
                  aria-pressed={value === selectedDate}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => setSelectedDate(value)}
                >
                  <span>{day}</span>
                  {eventCount > 0 && <i aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <p className="academic-calendar-legend"><i aria-hidden="true" /> Academic event</p>
        </section>

        <aside className="academic-agenda" aria-labelledby="academic-agenda-title">
          <p className="academic-agenda-kicker">DAY VIEW</p>
          <h3 id="academic-agenda-title">{formatDate(selectedDate, { weekday: "long", month: "long", day: "numeric" })}</h3>
          {selectedYear === todayYear && selectedMonth === todayMonth && dateParts(selectedDate)[2] === todayDay
            ? <span className="academic-agenda-today">Today</span>
            : null}

          {selectedEvents.length > 0 ? (
            <div className="academic-agenda-events" aria-live="polite">
              {selectedEvents.map((item) => (
                <article className="academic-event-card" key={`${item.start}-${item.title}`}>
                  <time dateTime={item.start}>{item.dates || formatDate(item.start, { month: "short", day: "numeric" })}</time>
                  <h4>{item.title}</h4>
                  {item.end > selectedDate && <span className="academic-event-status">In progress</span>}
                </article>
              ))}
            </div>
          ) : (
            <div className="academic-agenda-empty" role="status">
              <span className="academic-empty-mark" aria-hidden="true">—</span>
              <h4>No events scheduled</h4>
              <p>There are no academic dates on this day.</p>
            </div>
          )}

          {selectedEvents.length === 0 && upcomingEvents.length > 0 && (
            <div className="academic-upcoming">
              <h4>Coming up</h4>
              {upcomingEvents.map((item) => (
                <button className="academic-upcoming-event" type="button" key={`${item.start}-${item.title}`} onClick={() => selectDate(item.start)}>
                  <time dateTime={item.start}>{item.dates || formatDate(item.start, { month: "short", day: "numeric" })}</time>
                  <span>{item.title}</span>
                  <i aria-hidden="true">→</i>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
