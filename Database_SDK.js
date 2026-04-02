<script type="module">
  // Import the functions you need from the SDKs you need
  import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
  import { getAnalytics } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-analytics.js";
  import { getFirestore, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, query, where, getDocs } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";
  import { getDatabase, ref, set, get, update, remove, onValue } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-database.js";
  import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js";

  // Your web app's Firebase configuration
  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
  const firebaseConfig = {
    apiKey: "AIzaSyDdMwbrizbUJsZz7OCMRC0SkNBom4Dngic",
    authDomain: "astro-sync.firebaseapp.com",
    projectId: "astro-sync",
    storageBucket: "astro-sync.firebasestorage.app",
    messagingSenderId: "345577551059",
    appId: "1:345577551059:web:b18ffeb7d752d88ee8d026",
    measurementId: "G-PYSKSSGH4V"
  };

  // Initialize Firebase
  const app = initializeApp(firebaseConfig);
  const analytics = getAnalytics(app);
  const db = getFirestore(app);
  const realtimeDB = getDatabase(app);
  const auth = getAuth(app);

  // ═══ FIRESTORE COLLECTIONS REFERENCES ═══
  // Users Collection - Store user profiles and settings
  const usersCollection = collection(db, "users");
  
  // Projects Collection - Store user projects/tasks
  const projectsCollection = collection(db, "projects");
  
  // Tasks Collection - Store individual tasks within projects
  const tasksCollection = collection(db, "tasks");
  
  // Analytics Collection - Store user analytics data
  const analyticsCollection = collection(db, "analytics");
  
  // Settings Collection - Store user preferences and settings
  const settingsCollection = collection(db, "settings");
  
  // Notifications Collection - Store user notifications
  const notificationsCollection = collection(db, "notifications");

  // ═══ REALTIME DATABASE REFERENCES ═══
  // Active sessions ref
  const activeSessions = ref(realtimeDB, "activeSessions");
  
  // User presence ref
  const presence = ref(realtimeDB, "presence");
  
  // Real-time metrics ref
  const metrics = ref(realtimeDB, "metrics");

  // ═══ UTILITY FUNCTIONS FOR DATABASE OPERATIONS ═══
  
  // Initialize empty collections (create them if they don't exist)
  async function initializeDatabase() {
    console.log("Initializing Astro Database...");
    
    try {
      // Check if collections exist, if not create them with initialization documents
      const initCollections = [
        { name: "users", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } },
        { name: "projects", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } },
        { name: "tasks", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } },
        { name: "analytics", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } },
        { name: "settings", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } },
        { name: "notifications", data: { initialized: true, createdAt: new Date().toISOString(), version: "1.0" } }
      ];
      
      for (const coll of initCollections) {
        try {
          const docRef = doc(db, coll.name, "_system");
          await setDoc(docRef, coll.data, { merge: true });
          console.log(`✓ ${coll.name} collection initialized`);
        } catch (err) {
          console.warn(`Collection ${coll.name} creation attempt:`, err.message);
        }
      }
      
      // Initialize Realtime Database structure
      await set(activeSessions, { status: "initialized", timestamp: new Date().toISOString() });
      await set(presence, { initialized: true });
      await set(metrics, { initialized: true });
      
      console.log("✓ Database initialization complete");
    } catch (error) {
      console.error("Database initialization error:", error);
    }
  }

  // User Management Functions
  async function createUser(uid, userData) {
    try {
      const userRef = doc(db, "users", uid);
      await setDoc(userRef, {
        ...userData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      console.log("User created:", uid);
    } catch (error) {
      console.error("Error creating user:", error);
    }
  }

  async function getUser(uid) {
    try {
      const userRef = doc(db, "users", uid);
      const userSnap = await getDoc(userRef);
      return userSnap.exists() ? userSnap.data() : null;
    } catch (error) {
      console.error("Error getting user:", error);
      return null;
    }
  }

  // Project Management Functions
  async function addProject(userId, projectData) {
    try {
      const projectRef = doc(projectsCollection);
      await setDoc(projectRef, {
        ...projectData,
        userId: userId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      return projectRef.id;
    } catch (error) {
      console.error("Error adding project:", error);
    }
  }

  async function getProjectsByUser(userId) {
    try {
      const q = query(projectsCollection, where("userId", "==", userId));
      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Error getting projects:", error);
      return [];
    }
  }

  // Task Management Functions
  async function addTask(projectId, taskData) {
    try {
      const taskRef = doc(tasksCollection);
      await setDoc(taskRef, {
        ...taskData,
        projectId: projectId,
        completed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      return taskRef.id;
    } catch (error) {
      console.error("Error adding task:", error);
    }
  }

  async function getTasksByProject(projectId) {
    try {
      const q = query(tasksCollection, where("projectId", "==", projectId));
      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Error getting tasks:", error);
      return [];
    }
  }

  // Analytics Functions
  async function logAnalytics(userId, eventData) {
    try {
      const analyticsRef = doc(analyticsCollection);
      await setDoc(analyticsRef, {
        ...eventData,
        userId: userId,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error("Error logging analytics:", error);
    }
  }

  // Settings Functions
  async function getUserSettings(userId) {
    try {
      const settingsRef = doc(db, "settings", userId);
      const settingsSnap = await getDoc(settingsRef);
      return settingsSnap.exists() ? settingsSnap.data() : {};
    } catch (error) {
      console.error("Error getting settings:", error);
      return {};
    }
  }

  async function updateUserSettings(userId, settingsData) {
    try {
      const settingsRef = doc(db, "settings", userId);
      await setDoc(settingsRef, {
        ...settingsData,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (error) {
      console.error("Error updating settings:", error);
    }
  }

  // Notification Functions
  async function sendNotification(userId, notificationData) {
    try {
      const notifRef = doc(notificationsCollection);
      await setDoc(notifRef, {
        ...notificationData,
        userId: userId,
        read: false,
        createdAt: new Date().toISOString()
      });
    } catch (error) {
      console.error("Error sending notification:", error);
    }
  }

  async function getUserNotifications(userId) {
    try {
      const q = query(notificationsCollection, where("userId", "==", userId));
      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Error getting notifications:", error);
      return [];
    }
  }

  // Auth Functions
  async function registerUser(email, password) {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      return userCredential.user;
    } catch (error) {
      console.error("Error registering user:", error);
      throw error;
    }
  }

  async function loginUser(email, password) {
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      return userCredential.user;
    } catch (error) {
      console.error("Error logging in user:", error);
      throw error;
    }
  }

  async function logoutUser() {
    try {
      await signOut(auth);
      console.log("User logged out");
    } catch (error) {
      console.error("Error logging out:", error);
    }
  }

  // Initialize database on script load
  initializeDatabase();

  // Export functions globally for use in HTML
  window.db = {
    // Firestore refs
    usersCollection,
    projectsCollection,
    tasksCollection,
    analyticsCollection,
    settingsCollection,
    notificationsCollection,
    
    // Realtime DB refs
    activeSessions,
    presence,
    metrics,
    
    // User functions
    createUser,
    getUser,
    
    // Project functions
    addProject,
    getProjectsByUser,
    
    // Task functions
    addTask,
    getTasksByProject,
    
    // Analytics functions
    logAnalytics,
    
    // Settings functions
    getUserSettings,
    updateUserSettings,
    
    // Notification functions
    sendNotification,
    getUserNotifications,
    
    // Auth functions
    registerUser,
    loginUser,
    logoutUser,
    onAuthStateChanged: (callback) => onAuthStateChanged(auth, callback),
    
    // Initialize
    initializeDatabase
  };
</script>