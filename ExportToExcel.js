import React, { useState } from 'react';
import { db } from '../firebaseConfig';
import { collection, getDocs } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import './ExportToExcel.css';

const ExportToExcel = () => {
  const [loading, setLoading] = useState(false);

  /* ================= DATE PARSER ================= */
  const parseAnyDate = (value, sessionDate) => {
    if (!value) return null;

    // Firestore Timestamp
    if (value?.seconds) {
      return new Date(value.seconds * 1000);
    }

    // Time-only "HH:mm:ss"
    if (
      typeof value === 'string' &&
      /^\d{2}:\d{2}:\d{2}$/.test(value) &&
      sessionDate
    ) {
      const d = new Date(`${sessionDate}T${value}`);
      return isNaN(d) ? null : d;
    }

    // Date-time string
    if (typeof value === 'string') {
      const d = new Date(value.replace(',', ''));
      return isNaN(d) ? null : d;
    }

    const d = new Date(value);
    return isNaN(d) ? null : d;
  };

  /* ================= FORMAT DATE ================= */
  const formatDateTime = (value, sessionDate) => {
    const d = parseAnyDate(value, sessionDate);
    if (!d) return 'N/A';

    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = d.getFullYear();
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    const s = String(d.getSeconds()).padStart(2, '0');

    return `${dd}/${mm}/${yy} ${h}:${m}:${s}`;
  };

  /* ================= DEPARTMENT BREAK RULE ================= */
  const getAllowedBreakMinutes = (department) => {
    if (!department) return 90;
    return department.toLowerCase() === 'orcicare' ? 60 : 90;
  };

  /* ================= BREAK DETAILS ================= */
  const calculateBreakDetails = (breaks = [], sessionDate) => {
    let totalMs = 0;

    if (!Array.isArray(breaks)) {
      return { breakMinutes: 0, breakCount: 0 };
    }

    breaks.forEach((b) => {
      const start = parseAnyDate(b.breakStart, sessionDate);
      const end = parseAnyDate(b.breakEnd, sessionDate);

      if (start && end && end > start) {
        totalMs += end - start;
      }
    });

    return {
      breakMinutes: Math.floor(totalMs / 60000),
      breakCount: breaks.length
    };
  };

  /* ================= WORKING HOURS ================= */
  const calculateWorkingHours = (
    loginTime,
    logoutTime,
    breakMinutes,
    sessionDate
  ) => {
    const login = parseAnyDate(loginTime, sessionDate);
    const logout = parseAnyDate(logoutTime, sessionDate);

    if (!login || !logout || logout <= login) return 'N/A';

    const totalMs = logout - login - breakMinutes * 60000;
    if (totalMs <= 0) return '0:00';

    const totalMinutes = Math.floor(totalMs / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;

    return `${h}:${String(m).padStart(2, '0')}`;
  };

  /* ================= EXPORT ================= */
  const fetchDataAndExport = async () => {
    setLoading(true);

    try {
      const employeeSnapshot = await getDocs(collection(db, 'employee'));
      const rows = [];

      for (const employeeDoc of employeeSnapshot.docs) {
        const employeeData = employeeDoc.data();
        const department = employeeData.department || '';
        const allowedBreak = getAllowedBreakMinutes(department);

        // Skip resigned / terminated
        if (
          department &&
          ['resigned', 'terminated'].includes(department.toLowerCase())
        )
          continue;

        const Name = employeeData.displayName || 'N/A';

        const sessionsSnapshot = await getDocs(
          collection(db, 'employee', employeeDoc.id, 'sessions')
        );

        sessionsSnapshot.forEach((sessionDoc) => {
          const sData = sessionDoc.data();
          const DateStr = sessionDoc.id;

          const Year = DateStr.split('-')[0];
          const Month =
            sData.currentMonth ||
            new Date(DateStr).toLocaleString('en-US', { month: 'long' });

          /* 🔴 LEAVE */
          if (sData.isOnLeave) {
            rows.push({
              Name,
              Department: department,
              Year,
              Month,
              Date: DateStr,
              Status: 'On Leave',
              LeaveReason: sData.leaveReason || 'N/A',
              LoginTime: 'N/A',
              LogoutTime: 'N/A',
              BreakMinutes: 'N/A',
              AllowedBreak: allowedBreak,
              BreakCount: 'N/A',
              LongBreak: 'N/A',
              WorkingHours: 'N/A'
            });
            return;
          }

          /* 🟢 PRESENT */
          if (Array.isArray(sData.sessions) && sData.sessions.length > 0) {
            sData.sessions.forEach((session) => {
              const { breakMinutes, breakCount } =
                calculateBreakDetails(session.breaks, DateStr);

              rows.push({
                Name,
                Department: department,
                Year,
                Month,
                Date: DateStr,
                Status: 'Present',
                LeaveReason: 'N/A',

                LoginTime: formatDateTime(session.loginTime, DateStr),
                LogoutTime: formatDateTime(session.logoutTime, DateStr),

                BreakMinutes: breakMinutes,
                AllowedBreak: allowedBreak,
                BreakCount: breakCount,

                LongBreak: breakMinutes > allowedBreak ? 'YES' : 'NO',

                WorkingHours: calculateWorkingHours(
                  session.loginTime,
                  session.logoutTime,
                  breakMinutes,
                  DateStr
                )
              });
            });
          }
          /* ⚪ ABSENT */
          else {
            rows.push({
              Name,
              Department: department,
              Year,
              Month,
              Date: DateStr,
              Status: 'Absent',
              LeaveReason: 'N/A',
              LoginTime: 'N/A',
              LogoutTime: 'N/A',
              BreakMinutes: 0,
              AllowedBreak: allowedBreak,
              BreakCount: 0,
              LongBreak: 'NO',
              WorkingHours: '0:00'
            });
          }
        });
      }

      /* ================= EXCEL ================= */
      const worksheet = XLSX.utils.json_to_sheet(rows);
      const range = XLSX.utils.decode_range(worksheet['!ref']);

      // Highlight LongBreak rows
      for (let r = 1; r <= range.e.r; r++) {
        const longBreakCell = worksheet[`L${r + 1}`]; // LongBreak column
        if (longBreakCell?.v === 'YES') {
          for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = worksheet[XLSX.utils.encode_cell({ r, c })];
            if (cell) {
              cell.s = {
                fill: { fgColor: { rgb: 'FFF4CCCC' } }
              };
            }
          }
        }
      }

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        'Employee Attendance'
      );
      XLSX.writeFile(workbook, 'employee_attendance.xlsx');

      Swal.fire('Export Complete', 'Excel generated successfully!', 'success');
    } catch (err) {
      console.error(err);
      Swal.fire('Error', 'Export failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="export-button-container">
      <button
        className={`export-button ${loading ? 'loading' : ''}`}
        onClick={fetchDataAndExport}
        disabled={loading}
      >
        {loading ? 'Exporting...' : 'Download XLS'}
      </button>
    </div>
  );
};

export default ExportToExcel;
