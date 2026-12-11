import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-app-check.js';
import { getAI, getGenerativeModel, GoogleAIBackend } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-ai.js';
import { firebaseConfig, recaptchaSiteKey } from './firebase-config.js';

if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  // Local development uses an App Check debug token kept in an untracked file.
  try { self.FIREBASE_APPCHECK_DEBUG_TOKEN = (await import('../local.dev.js')).appCheckDebugToken; } catch { self.FIREBASE_APPCHECK_DEBUG_TOKEN = true; }
}
const app = initializeApp(firebaseConfig);
initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
export const ai = getAI(app, { backend: new GoogleAIBackend() });
export { getGenerativeModel };
