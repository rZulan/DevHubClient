import {mobileCallbackUri} from '../protocol';

export function redirectSystemPath({path, initial}: {path: string; initial: boolean}) {
  // The provider SDK and the browser session handle their own return URLs.
  const destination = path.split(/[?#]/, 1)[0];
  if (destination === mobileCallbackUri || /^com\.googleusercontent\.apps\.[\w-]+:\/oauthredirect$/i.test(destination)) {
    return initial ? '/workshop/home' : null;
  }
  return path;
}
