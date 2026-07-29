import React, { useState, useEffect } from 'react';
import { db } from '../firebaseConfig';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { useParams } from 'react-router-dom';
import './UserSession.css';
import UserHeader from './UserHeader';

const UserSessions = () => {
  const [sessions, setSessions] = useState([]);
  const [userName, setUserName] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const { userId } = useParams();
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [holidays, setHolidays] = useState([]); // State to store holidays
  const [userDepartment, setUserDepartment] = useState(''); // Store user department

  useEffect(() => {
    const fetchUserData = async () => {
      if (!userId) return;

      try {
        // Fetch user name and department
        const userDoc = await getDoc(doc(db, 'employee', userId));
        if (userDoc.exists()) {
          setUserName(userDoc.data().displayName);
          setUserDepartment(userDoc.data().department); // Set user department
        }

        // Fetch sessions
        const sessionsCollection = collection(db, 'employee', userId, 'sessions');
        const sessionSnapshot = await getDocs(sessionsCollection);
        const userSessions = sessionSnapshot.docs
          .map(doc => ({
            date: doc.id,
            ...doc.data(),
          }))
          .sort((a, b) => new Date(b.date) - new Date(a.date));
        setSessions(userSessions);

        // Fetch leave requests
        const leaveRequestsCollection = collection(db, 'leaveRequests');
        const leaveSnapshot = await getDocs(leaveRequestsCollection);
        const userLeaveRequests = leaveSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));
        setLeaveRequests(userLeaveRequests);

        // Fetch holidays
        const holidayCollection = collection(db, 'holidays');
        const holidaySnapshot = await getDocs(holidayCollection);
        const holidayData = holidaySnapshot.docs.map(doc => doc.data());
        setHolidays(holidayData); // Set the holidays data
      } catch (error) {
        console.error('Error fetching user data or sessions:', error);
      }
    };

    fetchUserData();
  }, [userId]);

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatDateTime = (dateString) => {
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  };

const calculateTotalBreakTime = (breaks) => {
  if (!breaks || breaks.length === 0) return '-';

  let totalSeconds = 0;

  for (const b of breaks) {
    if (!b.breakStart || !b.breakEnd) continue;

    const parseDateTime = (str) => {
      try {
        if (!str) return null;

        // 🟩 Case 1: "DD/MM/YYYY, HH:mm:ss" (24-hour)
        if (str.includes('/') && str.includes(',') && str.split('/')[0].length === 2) {
          const [datePart, timePart] = str.split(', ');
          const [day, month, year] = datePart.split('/').map(Number);
          const [hour, minute, second] = timePart.split(':').map(Number);
          return new Date(year, month - 1, day, hour, minute, second);
        }

        // 🟩 Case 2: "MM/DD/YYYY, hh:mm:ss AM/PM" (12-hour)
        if (str.includes('/') && str.toLowerCase().includes('m')) {
          const [datePart, timePartRaw] = str.split(', ');
          const [month, day, year] = datePart.split('/').map(Number);

          const [timePart, meridian] = timePartRaw.split(' ');
          let [hour, minute, second] = timePart.split(':').map(Number);

          if (meridian.toLowerCase() === 'pm' && hour < 12) hour += 12;
          if (meridian.toLowerCase() === 'am' && hour === 12) hour = 0;

          return new Date(year, month - 1, day, hour, minute, second);
        }

        // 🟩 Case 3: "HH:mm:ss" (time only)
        if (str.includes(':') && !str.includes('/')) {
          const [hour, minute, second] = str.split(':').map(Number);
          const now = new Date();
          return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, second);
        }

        return null;
      } catch {
        return null;
      }
    };

    const start = parseDateTime(b.breakStart);
    const end = parseDateTime(b.breakEnd);

    if (!start || !end || isNaN(start) || isNaN(end)) continue;

    let diff = (end - start) / 1000;
    if (diff < 0) diff += 24 * 3600; // next-day wrap fix
    totalSeconds += diff;
  }

  if (totalSeconds <= 0) return '-';

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  return `${hours} hr ${minutes} min`;
};





  const determineStatus = (sessionDate, sessionDetail) => {
    const today = new Date().toISOString().split('T')[0];

    // Check if a leave request exists for the date
    const leaveRequest = leaveRequests.find(
      (leave) =>
        leave.userId === userId &&
        new Date(leave.startDate) <= new Date(sessionDate) &&
        new Date(leave.endDate) >= new Date(sessionDate)
    );

    // If there's a leave request for the session date
    if (leaveRequest) {
      return `On Leave (${leaveRequest.leaveType || 'N/A'})`;
    }

    // Check for ongoing or forgotten attendance cases
    if (sessionDate === today && sessionDetail?.loginTime && !sessionDetail?.logoutTime) {
      return 'Ongoing';
    }

    if (sessionDetail?.loginTime && !sessionDetail?.logoutTime) {
      return 'Forgot to Mark Attendance';
    }

    // No login record for the day
    if (!sessionDetail?.loginTime) {
      return '-';
    }

    // Otherwise, the user is present
    return 'Present';
  };

  // Add Sundays as holidays
const addSundayHolidays = () => {
  const sundayHolidays = [];
  const today = new Date();
  
  // Iterate through the current year to add Sundays as holidays
  const startDate = new Date(today.getFullYear(), 0, 1); // Start of the year
  const endDate = new Date(today.getFullYear(), 11, 31); // End of the year

  while (startDate <= endDate) {
    if (startDate.getDay() === 0) { // Check if the day is Sunday
      sundayHolidays.push({
        date: startDate.toISOString().split('T')[0],
        sessions: [{ holiday: true, name: 'Sunday' }],
        currentMonth: startDate.toLocaleString('default', { month: 'long' }),
      });
    }
    startDate.setDate(startDate.getDate() + 1); // Move to the next day
  }

  return sundayHolidays;
};

  const filteredSessions = [
    ...sessions.map((session) => {
      const leaveForDate = leaveRequests.find(
        (leave) =>
          leave.userId === userId &&
          new Date(leave.startDate) <= new Date(session.date) &&
          new Date(leave.endDate) >= new Date(session.date)
      );
      return leaveForDate && !session.sessions
        ? { ...session, sessions: [{ onLeave: true }] }
        : session;
    }),
    ...holidays
      .filter(
        (holiday) =>
          holiday.departments.includes(userDepartment) &&
          new Date(holiday.date) <= new Date()
      )
      .map((holiday) => ({
        date: holiday.date,
        sessions: [{ holiday: true, name: holiday.name }],
        currentMonth: new Date(holiday.date).toLocaleString("default", {
          month: "long",
        }),
      })),
  ]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .filter((session) => {
      const month = session.currentMonth || "";
      const date = formatDate(session.date);
      const matchesMonth = month.toLowerCase().includes(monthFilter.toLowerCase());
      const matchesDate = date.toLowerCase().includes(dateFilter.toLowerCase());
      return (monthFilter === "" || matchesMonth) && (dateFilter === "" || matchesDate);
    });


  return (
    <>
      <UserHeader />
      <div className="sessions-panel-wrapper">
        <div className="user-session">
          <h2>Attendance {userName && `of ${userName}`}</h2>
          <button className="m-button-5" onClick={() => window.history.back()}>
            Back
          </button>

          <div className="session-table-container">
            {filteredSessions.length > 0 ? (
              <table className="session-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Date</th>
                    <th>Login Time</th>
                    <th>Logout Time</th>
                    <th>Break Time</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSessions.map((session) =>
                    Array.isArray(session.sessions)
                      ? session.sessions.map((sessionDetail, i) => (
                          <tr
                            key={`${session.date}-${i}`}
                            className={
                              sessionDetail.holiday
                                ? 'holiday-row'
                                : determineStatus(session.date, sessionDetail).includes('On Leave')
                                ? 'on-leave'
                                : determineStatus(session.date, sessionDetail).includes('Forgot to Mark Attendance')
                                ? 'forgot-to-mark'
                                : determineStatus(session.date, sessionDetail).includes('Ongoing')
                                ? 'ongoing'
                                : ''
                            }
                          >
                            <td>{session.currentMonth || '-'}</td>
                            <td>{formatDate(session.date)}</td>
                            <td>
                              {sessionDetail.holiday
                                ? '-'
                                : sessionDetail.loginTime
                                ? formatDateTime(sessionDetail.loginTime)
                                : '-'}
                            </td>
                            <td>
                              {sessionDetail.holiday
                                ? 'Holiday'
                                : sessionDetail.logoutTime
                                ? formatDateTime(sessionDetail.logoutTime)
                                : sessionDetail.onLeave
                                ? 'On Leave'
                                : sessionDetail.loginTime
                                ? 'Still Logged in'
                                : '-'}
                            </td>
                            <td>{sessionDetail.holiday ? '-' : sessionDetail.breaks ? calculateTotalBreakTime(sessionDetail.breaks) : '-'}</td>
                            <td>
                              {sessionDetail.holiday
                                ? sessionDetail.name
                                : determineStatus(session.date, sessionDetail)}
                            </td>
                          </tr>
                        ))
                      : null
                  )}
                </tbody>
              </table>
            ) : (
              <div className="loader-container">
                <svg className="load" viewBox="25 25 50 50">
                  <circle r="20" cy="50" cx="50"></circle>
                </svg>
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        .on-leave {
          background-color: rgba(255, 0, 0, 0.2); /* Light red */
        }
        .forgot-to-mark {
          background-color: rgba(25, 22, 242, 0.5); /* Light orange */
        }
        .ongoing {
          background-color: rgba(186, 255, 0, 0.5); /* Light yellow */
        }
        .holiday-row {
          background-color: rgba(239, 130, 6, 0.5); /* Light orange */
          font-weight: bold;
        }
      `}</style>
    </>
  );
};

export default UserSessions;
