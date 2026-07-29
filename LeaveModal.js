import React, { useState } from 'react';
import Modal from 'react-modal';
import { db } from '../firebaseConfig';
import { collection, addDoc, doc, setDoc, getDoc } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import './LeaveModal.css';
import { IoMdClose } from "react-icons/io";
import Swal from 'sweetalert2';
import emailjs from 'emailjs-com';

Modal.setAppElement('#root');

const LeaveModal = ({ isOpen, onRequestClose }) => {
  const [leaveType, setLeaveType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [leaveDays, setLeaveDays] = useState(0);
  const user = useSelector((state) => state.auth.user);

  /************** ✅ COUNT WORKING DAYS (NO WEEKENDS / RESTRICTED SATURDAY) **************/
  const calculateDays = (start, end, dept) => {
    if (!start || !end) { setLeaveDays(0); return; }

    let startD = new Date(start);
    let endD = new Date(end);
    let workingDays = 0;

    const department = dept?.trim().toLowerCase();

    while (startD <= endD) {
      const day = startD.getDay(); // 0=Sun, 6=Sat
      const dateNumber = startD.getDate();
      const weekOfMonth = Math.ceil(dateNumber / 7);

      let isOffDay = false;

      // ✅ OrciCare → Saturday + Sunday OFF
      if (department === "orcicare") {
        if (day === 0 || day === 6) isOffDay = true;
      }

      // ✅ UJustBe → Sunday OFF + Only 1st & 3rd Saturday OFF
      if (department === "ujustbe") {
        if (day === 0) isOffDay = true;

        if (day === 6 && (weekOfMonth === 1 || weekOfMonth === 3)) {
          isOffDay = true;
        }
      }

      if (!isOffDay) workingDays++;
      startD.setDate(startD.getDate() + 1);
    }

    setLeaveDays(workingDays);
  };

  /************** ✅ APPLY LEAVE **************/
  const handleApplyLeave = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;
    setIsSubmitting(true);

    if (!user) {
      setIsSubmitting(false);
      return;
    }

    if (!leaveType || !startDate || !endDate || !reason) {
      Swal.fire({
        icon: "warning",
        title: "Incomplete Fields!",
        text: "Please fill all required fields.",
      });
      setIsSubmitting(false);
      return;
    }

    try {
      // ✅ Save to leaveRequests
      await addDoc(collection(db, "leaveRequests"), {
        userId: user.uid,
        displayName: user.displayName || "Anonymous",
        leaveType,
        startDate,
        endDate,
        reason,
        leaveDays,
        status: "Pending",
        appliedDate: new Date().toISOString(),
      });

      // ✅ Update session in sessions collection
      let currentDate = new Date(startDate);
      const end = new Date(endDate);

      while (currentDate <= end) {
        const formatted = currentDate.toISOString().split("T")[0];
        const sessionDocRef = doc(db, "employee", user.uid, "sessions", formatted);

        await setDoc(sessionDocRef, {
          isOnLeave: true,
          leaveReason: reason,
        }, { merge: true });

        currentDate.setDate(currentDate.getDate() + 1);
      }

      // ✅ Send Email via EmailJS
      await emailjs.send(
        "service_r974ohe",
        "template_47oylcm",
        {
          user_name: user.displayName,
          user_email: user.email,
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          reason,
          leave_days: leaveDays,
        },
        "ALZM8KIHtWTmyOHJT"
      );

      Swal.fire({
        title: "Success!",
        text: "Leave request submitted and email sent.",
        icon: "success",
      });

      setLeaveType('');
      setStartDate('');
      setEndDate('');
      setReason('');
      setLeaveDays(0);
      onRequestClose();

    } catch (error) {
      console.error("Error:", error);
      Swal.fire({ icon: "error", title: "Error!", text: "Something went wrong!" });
    }

    setIsSubmitting(false);
  };


  /************** ✅ WEEKEND BLOCK FUNCTION **************/
  const blockWeekends = (selectedDate) => {
    const day = selectedDate.getDay();
    const dateNumber = selectedDate.getDate();
    const weekOfMonth = Math.ceil(dateNumber / 7);
    const dept = user.department?.trim().toLowerCase();

    if (dept === "orcicare") {
      if (day === 0 || day === 6) return "OrciCare has Saturday & Sunday off";
    }

    if (dept === "ujustbe") {
      if (day === 0) return "Sunday is weekly off";
      if (day === 6 && (weekOfMonth === 1 || weekOfMonth === 3))
        return "Only 2nd & 4th Saturdays are working";
    }

    return "";
  };


  return (
    <Modal isOpen={isOpen} onRequestClose={onRequestClose} className="modal" overlayClassName="overlay">
      <button className="close-modal" onClick={onRequestClose}><IoMdClose /></button>

      <h2>Apply for Leave</h2>

      <form onSubmit={handleApplyLeave}>
        <div className="leave-container">

          {/* LEAVE TYPE */}
          <div className="form-group">
            <label>Leave Type:<sup>*</sup></label>
            <select
              value={leaveType}
              onChange={(e) => {
                setLeaveType(e.target.value);

                // ✅ Auto-fill End Date for Half-Day
                if (e.target.value === "Half-Day Leave" && startDate) {
                  setEndDate(startDate);
                  calculateDays(startDate, startDate, user.department);
                }
              }}
              required
            >
              <option value="" disabled>Select leave type</option>
              <option value="Sick Leave">Sick Leave</option>
              <option value="Casual Leave">Casual Leave</option>
              <option value="Unpaid Leave">Unpaid Leave</option>
              <option value="CompOff Leave">CompOff Leave</option>
              <option value="Out of Office - Official Engagement(s)
">Out of Office - Official Engagement(s)
</option>
                  <option value="Half-Day Leave">Half-Day Leave</option>
              <option value="Forgot to Mark Attendance">Forgot to Mark Attendance</option>
            </select>
          </div>

          {/* START DATE */}
          <div className="form-group">
            <label>Start Date:<sup>*</sup></label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                const selected = new Date(e.target.value);
                const msg = blockWeekends(selected);
                if (msg !== "") {
                  Swal.fire({ icon: "warning", title: "Invalid Date", text: msg });
                  return;
                }

                setStartDate(e.target.value);
                calculateDays(e.target.value, endDate, user.department);

                if (leaveType === "Half-Day Leave") {
                  setEndDate(e.target.value);
                  calculateDays(e.target.value, e.target.value, user.department);
                }
              }}
              required
            />
          </div>

          {/* END DATE */}
          <div className="form-group">
            <label>End Date:<sup>*</sup></label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                const selected = new Date(e.target.value);
                const msg = blockWeekends(selected);
                if (msg !== "") {
                  Swal.fire({ icon: "warning", title: "Invalid Date", text: msg });
                  return;
                }

                setEndDate(e.target.value);
                calculateDays(startDate, e.target.value, user.department);
              }}
              required
              disabled={leaveType === "Half-Day Leave"}
            />
          </div>

          {/* ✅ Display days */}
          {leaveDays > 0 && (
            <p style={{ color: "red", fontWeight: "600" }}>
              Leave applied for: {leaveDays} {leaveDays > 1 ? "days" : "day"}
            </p>
          )}

          {/* REASON */}
          <div className="form-group">
            <label>Reason:<sup>*</sup></label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} required></textarea>
          </div>
        </div>

        <div className="button-container">
          <button className="m-button-3 submit-btn" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Applying..." : "Apply"}
          </button>
          <button className="m-button-4 submit-btn" type="button" onClick={onRequestClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
};

export default LeaveModal;
