export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. iframe permissions or HTTP contexts)
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  return false;
}

export interface SharePageOptions {
  url: string;
  title: string;
  text: string;
}

export interface SharePageResult {
  url: string;
  copied: boolean;
  shared: boolean;
  cancelled: boolean;
}

/**
 * Triggers the native OS Web Share sheet immediately inside the user gesture
 * whenever `navigator.share` is available (desktop or mobile).
 * Falls back to reliable clipboard copy if Web Share is unavailable or blocked.
 */
export function sharePublicPage(options: SharePageOptions): Promise<SharePageResult> {
  const { url, title, text } = options;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const sharePromise = navigator.share({ title, text, url });
      return Promise.resolve(sharePromise).then(
        () => ({
          url,
          shared: true,
          copied: false,
          cancelled: false,
        }),
        async (err: any) => {
          if (err?.name === 'AbortError') {
            return {
              url,
              shared: false,
              copied: false,
              cancelled: true,
            };
          }
          const copied = await copyTextToClipboard(url);
          return {
            url,
            shared: false,
            copied,
            cancelled: false,
          };
        }
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return Promise.resolve({
          url,
          shared: false,
          copied: false,
          cancelled: true,
        });
      }
    }
  }

  return copyTextToClipboard(url).then((copied) => ({
    url,
    shared: false,
    copied,
    cancelled: false,
  }));
}
