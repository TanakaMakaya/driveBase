// Local dev talks to localhost; any deployed hostname talks to Railway.
const PROD_API_URL = 'https://drivebase-production.up.railway.app/api'\;
const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

export const API_URL = isLocal ? 'http://localhost:8000/api' : PROD_API_URL;
