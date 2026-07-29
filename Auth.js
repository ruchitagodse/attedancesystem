import React, { useState, useEffect, useCallback  } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { auth, db } from '../firebaseConfig';
import { GoogleAuthProvider,signInWithPopup, signOut, OAuthProvider, setPersistence, browserSessionPersistence } from 'firebase/auth';
import { doc, collection, getDocs, setDoc, updateDoc, getDoc, arrayUnion, query, where, onSnapshot } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { setUser, clearUser } from '../store/authSlice';
import './Auth.css';
import MicrosoftLogo from '../microsoft-logo.png';
import UjustbeLogo from '../videoframe_logo.png';
import LeaveModal from './LeaveModal';
import UserNotifications from './UserNotifications';
import { AiOutlineLogin } from "react-icons/ai";
import { MdOutlineArrowForwardIos } from "react-icons/md";



const Auth = () => { 
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleString());
  const [sessionId, setSessionId] = useState(localStorage.getItem('sessionId') || null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [currentDate, setCurrentDate] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loginTime, setLoginTime] = useState(localStorage.getItem('loginTime') || null);
  const [slogans, setSlogans] = useState([]);
  const [currentSlogan, setCurrentSlogan] = useState({ title: '', description: '' });
  const [onBreak, setOnBreak] = useState(null); // Store break start time
  const [elapsedTime, setElapsedTime] = useState(0); // Time elapsed in seconds

  

  useEffect(() => {
    if (!user) return;

    const notificationsRef = collection(db, 'employee', user.uid, 'notifications');
    const notificationsQuery = query(notificationsRef, where('read', '==', false));

    const unsubscribe = onSnapshot(notificationsQuery, (snapshot) => {
      if (!snapshot.empty) {
        const fetchedNotifications = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setNotifications(fetchedNotifications);
        setUnreadCount(fetchedNotifications.length);
      } else {
        setNotifications([]);
        setUnreadCount(0);
      }
    }, (error) => {
      console.error('Error in onSnapshot:', error);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    const date = new Date();
    setCurrentDate(date.toLocaleDateString('en-GB'));
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleString());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Update the elapsed time every second
    let timer;
    if (onBreak) {
      timer = setInterval(() => {
        const now = new Date().getTime();
        const breakStart = new Date(onBreak).getTime();
        setElapsedTime(Math.floor((now - breakStart) / 1000)); // Time in seconds
      }, 1000);
    } else {
      setElapsedTime(0);
    }

    return () => clearInterval(timer); // Cleanup timer
  }, [onBreak]);


  useEffect(() => {
    if (user) {
      checkAndCreateNewSession();
    
    }
  }, [user]);
  const formatDate = (date) => {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
    return new Intl.DateTimeFormat('en-US', options).format(date).replace(',', '');
  };
  
  const checkAndCreateNewSession = async () => {
    if (!user || !user.uid) {
      console.log("No user logged in. Skipping session creation.");
      return;
    }
  
    const currentDate = new Date().toISOString().split('T')[0]; // YYYY-MM-DD for document ID
    const currentTime = formatDate(new Date()); // MM/DD/YYYY HH:mm:ss format
    const sessionRef = doc(db, 'employee', user.uid, 'sessions', currentDate);
  
    try {
      const sessionDoc = await getDoc(sessionRef);
  
      if (sessionDoc.exists()) {
        console.log("Session already exists for today. Fetching first login time...");
        const sessionData = sessionDoc.data();
        const firstLoginSession = sessionData.sessions[0]; // First login session of the day
  
        setLoginTime(firstLoginSession.loginTime);
        setSessionId(firstLoginSession.sessionId);
        localStorage.setItem('sessionId', firstLoginSession.sessionId);
      } else {
        console.log("No session exists for today. Creating a new session...");
  
        const newSession = {
          sessionId: new Date().toISOString(),
          loginTime: currentTime, // Formatted first login time
          logoutTime: null,
        };
  
        await setDoc(sessionRef, {
          sessions: arrayUnion(newSession),
          currentMonth: new Date().toLocaleString('default', { month: 'long' }),
        });
  
        console.log("New session created:", newSession);
        setSessionId(newSession.sessionId);
        setLoginTime(newSession.loginTime);
        localStorage.setItem('sessionId', newSession.sessionId);
        localStorage.setItem('lastSessionDate', currentDate);
      }
    } catch (error) {
      console.error("Error managing session:", error);
    }
  };
  

 const handleLogin = async (providerType = 'microsoft') => {
  try {
    let provider;

    if (providerType === 'google') {
      provider = new GoogleAuthProvider();
    } else {
      provider = new OAuthProvider('microsoft.com');
      provider.setCustomParameters({ prompt: 'select_account' });
    }

    await setPersistence(auth, browserSessionPersistence);
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    const userRef = doc(db, 'employee', user.uid);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      await setDoc(userRef, {
        displayName: user.displayName || 'Guest',
        email: user.email,
      });
    } else {
      await updateDoc(userRef, {
        displayName: user.displayName || 'Guest',
        email: user.email,
      });
    }

 const userData = {
  uid: user.uid,
  displayName: user.displayName || 'Guest',
  email: user.email,
};

dispatch(setUser(userData));


    const currentDate = new Date().toISOString().split('T')[0];
    const sessionRef = doc(db, 'employee', user.uid, 'sessions', currentDate);
    const sessionDoc = await getDoc(sessionRef);

    if (sessionDoc.exists()) {
      const sessionData = sessionDoc.data();
      const firstLoginSession = sessionData.sessions[0];

      setLoginTime(firstLoginSession.loginTime);
      setSessionId(firstLoginSession.sessionId);
      localStorage.setItem('sessionId', firstLoginSession.sessionId);
      localStorage.setItem('loginTime', firstLoginSession.loginTime);
    } else {
      const newSession = {
        sessionId: new Date().toISOString(),
        loginTime: formatDate(new Date()),
        logoutTime: null,
      };

      await setDoc(sessionRef, {
        sessions: arrayUnion(newSession),
        currentMonth: new Date().toLocaleString('default', { month: 'long' }),
      });

      setSessionId(newSession.sessionId);
      setLoginTime(newSession.loginTime);
      localStorage.setItem('sessionId', newSession.sessionId);
      localStorage.setItem('loginTime', newSession.loginTime);
    }
  } catch (error) {
    console.error('Error during login:', error);
  }
};



const handleLogout = async () => {
  if (!user || !user.uid) {
    console.log("No user logged in. Cannot perform logout.");
    return;
  }

  const currentDate = new Date().toISOString().split('T')[0]; // Today's date in YYYY-MM-DD format
  const currentTime = new Date().toLocaleString("en-US", { 
    month: '2-digit', 
    day: '2-digit', 
    year: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit',  
    second: '2-digit',
  }); // MM/DD/YYYY HH:mm:ss format

  const sessionRef = doc(db, 'employee', user.uid, 'sessions', currentDate);

  try {
    // Get today's session document
    const sessionDoc = await getDoc(sessionRef);

    if (sessionDoc.exists()) {
      const sessionData = sessionDoc.data();

      // Update logout time for the current session
      const updatedSessions = sessionData.sessions.map((session) => {
        if (session.sessionId === localStorage.getItem('sessionId')) {
          return { ...session, logoutTime: currentTime }; // Add logout time
        }
        return session;
      });

      // Save the updated session data back to Firestore
      await updateDoc(sessionRef, { sessions: updatedSessions });
      console.log("Logout time successfully updated in Firestore:", currentTime);
    } else {
      console.log("No session found for today. Cannot update logout time.");
    }

    // Clear local storage
    localStorage.removeItem('sessionId');
    // localStorage.removeItem('lastSessionDate');

    // Clear application state
    setSessionId(null);
    setLoginTime(null);
   dispatch(clearUser());  // Clear Redux state if using Redux

    // Sign the user out of Firebase Authentication
    await signOut(auth);
    console.log("User logged out successfully.");
  } catch (error) {
    console.error("Error during logout:", error);
  }
};
  
  const fetchBreakState = async (user, sessionId) => {
    if (!user?.uid) {
      console.error("User UID is not available");
      return; // Exit if user UID is not available
    }
    
    if (!sessionId) {
      console.error("Session ID is missing");
      return; // Exit if sessionId is missing
    }
  
    const currentDate = new Date().toISOString().split("T")[0]; // Get the current date
    const sessionRef = doc(db, "employee", user.uid, "sessions", currentDate);
  
    try {
      const sessionDoc = await getDoc(sessionRef);
      if (sessionDoc.exists()) {
        const sessionData = sessionDoc.data();
        console.log("Session Data:", sessionData); // Debugging session data
        const currentSession = sessionData?.sessions?.find(
          (session) => session.sessionId === sessionId
        );
  
        if (currentSession?.onBreak !== undefined) {
          console.log("Current Session Break State:", currentSession.onBreak); // Debug the break state
          setOnBreak(currentSession.onBreak); // Restore break start time
        } else {
          console.log("Session does not have an onBreak property or session not found.");
        }
      } else {
        console.log("No session document found for today's date.");
      }
    } catch (error) {
      console.error("Error fetching break state:", error);
    }
  };
  
  useEffect(() => {
    if (user?.uid && sessionId) {
      fetchBreakState(user, sessionId); // Call function with user and sessionId
    }
  }, [user?.uid, sessionId]);

 // ✅ Helper: always use 24-hour formatted string
const formatTime24 = (date = new Date()) =>
  date.toLocaleTimeString("en-GB", { hour12: false });

const handleBreakToggle = async () => {
  if (!user?.uid || !sessionId) return;
  const currentDate = new Date().toISOString().split("T")[0];
  const sessionRef = doc(db, "employee", user.uid, "sessions", currentDate);

  try {
    const sessionDoc = await getDoc(sessionRef);
    if (!sessionDoc.exists()) return;

    const sessionData = sessionDoc.data();
    const updatedSessions = sessionData.sessions.map((session) => {
      if (session.sessionId === sessionId) {
        if (!session.breaks) session.breaks = [];

        if (onBreak) {
          // ✅ End Break
          const breakEnd = new Date();
          session.breaks.push({
            breakStart: onBreak.display,
            breakEnd: formatTime24(breakEnd),
          });
          session.onBreak = null;

          // 🔥 Immediately reflect UI change
          setOnBreak(null);
        } else {
          // ✅ Start Break
          const breakStart = new Date();
          const breakObj = {
            fullTime: breakStart.toISOString(),
            display: formatTime24(breakStart),
          };

          session.onBreak = breakObj;

          // 🔥 Instant UI update (no waiting for Firestore)
          setOnBreak(breakObj);
          setElapsedTime(0); // reset timer display
        }
      }
      return session;
    });

    // Update Firestore asynchronously
    await updateDoc(sessionRef, { sessions: updatedSessions });

  } catch (error) {
    console.error("Error toggling break:", error);
  }
};

// ✅ UseEffect: track elapsed time correctly
useEffect(() => {
  let timer;
  if (onBreak?.fullTime) {
    timer = setInterval(() => {
      const now = Date.now();
      const start = new Date(onBreak.fullTime).getTime();
      if (isNaN(start)) {
        setElapsedTime(0);
        return;
      }
      setElapsedTime(Math.floor((now - start) / 1000));
    }, 1000);
  } else {
    setElapsedTime(0);
  }

  return () => clearInterval(timer);
}, [onBreak]);

// ✅ Format elapsed time safely
const formatTime = (seconds) => {
  if (!seconds || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}`;
};

  
 

  useEffect(() => {
    const fetchSlogans = async () => {
      try {
        const slogansCollection = collection(db, 'slogans');
        const sloganSnapshot = await getDocs(slogansCollection);
        const slogansList = sloganSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        setSlogans(slogansList);
      } catch (error) {
        console.error('Error fetching slogans:', error);
      }
    };

    fetchSlogans();
  }, []);

  useEffect(() => {
    if (slogans.length > 0) {
      const dayOfYear = new Date().getFullYear() + new Date().getDate();
      const sloganIndex = dayOfYear % slogans.length;
      setCurrentSlogan(slogans[sloganIndex]);
    }
  }, [slogans]);

 
 
  return (
    <>
      <section className='mainContainer'>
        <div className='headerMain'>
          <div className='logoN'>
            <img src={UjustbeLogo} alt="UJUSTBE Logo" />
          </div>

          {user && (
            <div className='HeaderRight'>
              <nav>

                <div className='background-tabs'>
                <Link to={"/policy"} className="m-button-2">Policy Updates</Link>
                  <button className="m-button-2" onClick={() => setIsModalOpen(true)}>
                    Apply Leave
                  </button>

                  <LeaveModal
                    isOpen={isModalOpen}
                    onRequestClose={() => setIsModalOpen(false)}
                  />
                  <Link to={`/user-session/${user.uid}`} className="m-button-2">View Your Attendance</Link>
                </div>

              </nav>
              <UserNotifications /> 
            </div>

          )}

        </div>


        <div className='loginMain'>
          <div className='loginLeft'>
          <h1>{currentSlogan.title}</h1>
          <p>{currentSlogan.description}</p>
          
                <button className="m-button">
                    Let's Go <MdOutlineArrowForwardIos />
                </button>
            
          </div>
          <div className='LoginRight'>
            <div className='loginBox'>
              {!user ? (
                <>
                  <div className="loggedInContainer">
                    <h1>Mark your Attendance</h1>
         



                   <div className="auth-container">
  <button onClick={() => handleLogin('microsoft')} className="btn">
                <img src={MicrosoftLogo} alt="Microsoft Logo" />
</button>

  <div className="divider"><span></span></div>

 <button className="gsi-material-button" onClick={() => handleLogin('google')}>
  <div className="gsi-material-button-state"></div>
  <div className="gsi-material-button-content-wrapper">
    <div className="gsi-material-button-icon">
      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
    </div>
    <span className="gsi-material-button-contents">Sign in with Google</span>
    <span style={{ display: 'none' }}>Sign in with Google</span>
  </div>
</button>

</div>

                  </div>
                </>
              ) : (
                <div className="loggedInContainer">
                  <p className="greeting">Welcome, {user.displayName || 'Guest'}!</p>


                  <p className="time">
                     </p>
                     <p className="time">
  Today's Date: {loginTime && new Date(loginTime).toLocaleDateString('en-GB')}
</p>
<p className="time">
  Login Time: {loginTime && new Date(loginTime).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
</p>


                  <div className="break-system">
      
      <div>
{onBreak ? (
  <p className="elapsed-time">
    You are on the Break Time: {formatTime(elapsedTime || 0)}
  </p>
) : (
  <p className="elapsed-time"></p>
)}

      </div>
      <button 
        className={onBreak ? 'end-break' : 'start-break'} 
        onClick={ handleBreakToggle}
      >
        {onBreak ? "End Break" : "Start Break"}
      </button>
    </div>
     <button className="m-button" onClick={handleLogout}>
                    <AiOutlineLogin />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

      </section>
    </>
  );
};

export default Auth;
