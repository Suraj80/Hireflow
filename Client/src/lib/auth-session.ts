const ACCESS_TOKEN_STORAGE_KEY = "hireflow.accessToken";

const readStoredAccessToken = () => {
  try {
    return sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStoredAccessToken = (token: string | null) => {
  try {
    if (token) {
      sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures (private mode, blocked storage, etc.).
  }
};

let accessToken: string | null = readStoredAccessToken();
let unauthorizedHandler: (() => void) | null = null;

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  writeStoredAccessToken(token);
}

export function clearAccessToken() {
  accessToken = null;
  writeStoredAccessToken(null);
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized() {
  unauthorizedHandler?.();
}
