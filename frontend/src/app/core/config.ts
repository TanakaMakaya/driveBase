// Local dev talks to localhost; any deployed hostname talks to Railway.
const PROD_API_URL = 'https://drivebase-production.up.railway.app/api';
const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

export const API_URL = isLocal ? 'http://localhost:8000/api' : PROD_API_URL;

/** "Web application" client ID from Google Cloud (it is public). Leave empty to hide the Google button. */
export const GOOGLE_CLIENT_ID = '862099287922-0m2210m3lt17a6jbftdlgo5jipk0j3jd.apps.googleusercontent.com';
