// Google sign-in needs a Web OAuth client ID from the Google Cloud console (see README).
// Provide it at build time: VITE_GOOGLE_WEB_CLIENT_ID=xxxx.apps.googleusercontent.com
export const GOOGLE_WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || '';
