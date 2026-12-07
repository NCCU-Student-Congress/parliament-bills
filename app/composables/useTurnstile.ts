import { onBeforeUnmount, onMounted, ref } from 'vue';

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

type TurnstileWindow = Window & { turnstile?: TurnstileApi };

const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
// The flexible widget never shrinks below this width, so narrower phones get the compact one.
const FLEXIBLE_MIN_WIDTH = 300;

function loadTurnstile() {
  const win = window as TurnstileWindow;
  if (win.turnstile) return Promise.resolve(win.turnstile);

  return new Promise<TurnstileApi>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_URL}"]`);

    if (!script) {
      script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }

    script.addEventListener(
      'load',
      () => (win.turnstile ? resolve(win.turnstile) : reject(new Error('Turnstile 未載入'))),
      { once: true },
    );
    script.addEventListener(
      'error',
      () => {
        // Remove the failed tag so the next visit to this page can try again.
        script.remove();
        reject(new Error('Turnstile 載入失敗'));
      },
      { once: true },
    );
  });
}

// Renders a Turnstile widget into `container` on mount. `loadError` is set when the widget cannot
// be shown, and the form should tell the user instead of letting them submit.
export function useTurnstile(action: string) {
  const runtimeConfig = useRuntimeConfig();
  const container = ref<HTMLElement | null>(null);
  const token = ref('');
  const loadError = ref('');
  let widgetId: string | undefined;
  let isUnmounted = false;

  onMounted(async () => {
    const siteKey = runtimeConfig.public.turnstileSiteKey;

    if (!siteKey) {
      loadError.value = '尚未設定人機驗證，暫時無法使用。';
      return;
    }

    try {
      const turnstile = await loadTurnstile();
      if (isUnmounted || !container.value) return;

      widgetId = turnstile.render(container.value, {
        sitekey: siteKey,
        action,
        theme: 'light',
        size: container.value.clientWidth < FLEXIBLE_MIN_WIDTH ? 'compact' : 'flexible',
        callback: (value: string) => {
          token.value = value;
        },
        'expired-callback': () => {
          token.value = '';
        },
        'error-callback': () => {
          token.value = '';
        },
      });
    } catch (error) {
      console.error('人機驗證載入失敗:', error);
      loadError.value = '人機驗證載入失敗，請重新整理頁面後再試。';
    }
  });

  onBeforeUnmount(() => {
    isUnmounted = true;
    if (widgetId) (window as TurnstileWindow).turnstile?.remove(widgetId);
  });

  // Tokens are single-use, so get a fresh one after every request while the page stays open.
  function reset() {
    token.value = '';
    if (widgetId) (window as TurnstileWindow).turnstile?.reset(widgetId);
  }

  return { container, token, loadError, reset };
}
