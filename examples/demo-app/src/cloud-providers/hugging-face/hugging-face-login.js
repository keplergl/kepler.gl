// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import Window from 'global/window';

// `contribute-repos` can create repos and only touch the ones this app created.
const SCOPES = 'openid profile contribute-repos';
const LOGIN_STATE = 'hugging-face';
const LOGIN_CHANNEL = 'kepler.gl:hugging-face-login';
const LOGIN_TIMEOUT = 5 * 60 * 1000;

/** The Hub client keeps its own state in a JSON encoded `state` parameter. */
function isHuggingFaceRedirect(href) {
  try {
    return JSON.parse(new URL(href).searchParams.get('state')).state === LOGIN_STATE;
  } catch (err) {
    return false;
  }
}

/**
 * Runs on the /auth page: hand the OAuth redirect back to the tab that started the login.
 * Hugging Face pages are served with `Cross-Origin-Opener-Policy: same-origin`, which clears
 * `window.opener`, so this uses a same-origin BroadcastChannel instead of postMessage.
 * @returns {boolean} whether the current page is a Hugging Face redirect
 */
export function relayHuggingFaceLogin() {
  const {href} = Window.location;
  if (!isHuggingFaceRedirect(href)) {
    return false;
  }
  const channel = new BroadcastChannel(LOGIN_CHANNEL);
  channel.postMessage({redirectedUrl: href});
  channel.close();
  Window.close();
  return true;
}

/**
 * Wait for the redirect that carries our nonce. The popup always looks closed once it reaches
 * Hugging Face (see above), so an abandoned login can only be detected with a timeout.
 */
function waitForRedirect(nonce, signal) {
  return new Promise((resolve, reject) => {
    const restarted = new Error('Hugging Face login was restarted');
    if (signal.aborted) {
      reject(restarted);
      return;
    }
    const channel = new BroadcastChannel(LOGIN_CHANNEL);
    let timer = null;
    const finish = (settle, value) => {
      Window.clearTimeout(timer);
      channel.close();
      settle(value);
    };
    timer = Window.setTimeout(
      () => finish(reject, new Error('Hugging Face login timed out')),
      LOGIN_TIMEOUT
    );
    signal.addEventListener('abort', () => finish(reject, restarted));
    channel.onmessage = ({data}) => {
      const state = new URL(data.redirectedUrl).searchParams.get('state');
      // Another kepler.gl tab may be logging in at the same time
      if (JSON.parse(state).nonce === nonce) {
        finish(resolve, data.redirectedUrl);
      }
    };
  });
}

/**
 * OAuth authorization code flow with PKCE, in a popup.
 * @param {string} clientId
 * @param {AbortSignal} signal aborts waiting for the user
 */
export async function loginToHuggingFace(clientId, signal) {
  // Open synchronously: browsers block popups that are opened after an await
  const popup = Window.open('', '_blank', 'width=1024,height=716');
  if (!popup) {
    throw new Error('Hugging Face login popup was blocked');
  }

  try {
    const {oauthLoginUrl, oauthHandleRedirect} = await import('@huggingface/hub');
    const session = {};
    const loginUrl = await oauthLoginUrl({
      clientId,
      scopes: SCOPES,
      redirectUrl: `${Window.location.origin}/auth`,
      state: LOGIN_STATE,
      localStorage: session
    });
    const redirect = waitForRedirect(session.nonce, signal);
    if (!signal.aborted) {
      popup.location.href = loginUrl;
    }
    const redirectedUrl = await redirect;
    return await oauthHandleRedirect({redirectedUrl, ...session});
  } catch (err) {
    popup.close();
    throw err;
  }
}
