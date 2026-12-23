// Firebase web config. It is public by design: access control comes from the
// Firestore security rules (firestore.rules) and Auth, not from hiding this.
// Override any field with VITE_FIREBASE_* env vars to point at another project.
const env = import.meta.env;

export const useEmulators = env.VITE_USE_EMULATORS === 'true';

export const firebaseConfig = useEmulators
  ? { apiKey: 'demo-key', authDomain: 'demo-astro.firebaseapp.com', projectId: 'demo-astro', appId: 'demo' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyDdMwbrizbUJsZz7OCMRC0SkNBom4Dngic',
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'astro-sync.firebaseapp.com',
      projectId: env.VITE_FIREBASE_PROJECT_ID || 'astro-sync',
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'astro-sync.firebasestorage.app',
      messagingSenderId: env.VITE_FIREBASE_SENDER_ID || '345577551059',
      appId: env.VITE_FIREBASE_APP_ID || '1:345577551059:web:b18ffeb7d752d88ee8d026',
    };
