import React from 'react';
import ReactDOM from 'react-dom/client';
import { Mic, ShieldAlert, ShieldCheck } from 'lucide-react';

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  MIC_CONSTRAINTS,
  classifyMicError,
  siteSettingsUrl,
} from '@/lib/recorder';

import '@/app/sidepanel/fonts.css';
import '@/app/sidepanel/style.css';
import './page.css';

type Status =
  | 'ready'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'not-found'
  | 'failed';

/**
 * Close the permission tab. `window.close()` only works for script-opened
 * windows, so a tab created by `chrome.tabs.create` must be removed through
 * the tabs API; keep `window.close()` as the fallback for a popup/window.
 */
function closeThisPage(): void {
  const api = typeof chrome === 'undefined' ? null : chrome;
  if (!api?.tabs?.getCurrent || !api.tabs.remove) {
    window.close();
    return;
  }
  try {
    api.tabs.getCurrent((tab) => {
      const id = tab?.id;
      if (typeof id !== 'number') {
        window.close();
        return;
      }
      api.tabs.remove(id).catch(() => window.close());
    });
  } catch {
    window.close();
  }
}

function settingsSummary(settings: MediaTrackSettings | undefined): string {
  if (!settings) {
    return '';
  }
  const parts: string[] = [];
  if (settings.sampleRate) {
    parts.push(`${settings.sampleRate} Hz`);
  }
  if (settings.channelCount) {
    parts.push(`${settings.channelCount} kênh`);
  }
  return parts.join(' · ');
}

function MicPermissionPage() {
  const [status, setStatus] = React.useState<Status>('ready');
  const [detail, setDetail] = React.useState('');
  const [error, setError] = React.useState('');
  const [settingsError, setSettingsError] = React.useState('');

  const openSiteSettings = () => {
    setSettingsError('');
    const fail = () => {
      setSettingsError(
        'Không mở được cài đặt tự động. Mở chrome://settings/content/siteDetails rồi chọn Cho phép cho Riff.',
      );
    };
    if (typeof chrome === 'undefined' || !chrome.runtime?.id || !chrome.tabs?.create) {
      fail();
      return;
    }
    try {
      chrome.tabs.create({ url: siteSettingsUrl(chrome.runtime.id) }).catch(fail);
    } catch {
      fail();
    }
  };

  const grant = async () => {
    if (status === 'requesting') {
      return;
    }
    setStatus('requesting');
    setError('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS,
      });
      const settings = stream.getAudioTracks()[0]?.getSettings();
      stream.getTracks().forEach((track) => track.stop());

      setStatus('granted');
      setDetail(settingsSummary(settings));
      try {
        await chrome.runtime.sendMessage({ type: 'MIC_PERMISSION_GRANTED' });
      } catch {
        // The panel also re-queries on focus; the message is best-effort.
      }
      window.setTimeout(closeThisPage, 300);
    } catch (caught) {
      const kind = classifyMicError(
        caught instanceof Error ? caught : { name: undefined },
      );
      setStatus(kind === 'denied' ? 'denied' : kind === 'not-found' ? 'not-found' : 'failed');
      setError(caught instanceof Error ? caught.message : String(caught));
      try {
        await chrome.runtime.sendMessage({
          type: 'MIC_PERMISSION_DENIED',
          reason: kind,
        });
      } catch {
        // The side panel also re-queries on focus.
      }
    }
  };

  // If the learner grants from Chrome's site settings and comes back to this
  // page, pick it up without prompting again.
  const grantRef = React.useRef(grant);
  React.useEffect(() => {
    grantRef.current = grant;
  });

  React.useEffect(() => {
    if (status !== 'denied' && status !== 'not-found' && status !== 'failed') {
      return;
    }

    let disposed = false;
    const check = async () => {
      if (!navigator.permissions?.query) {
        return;
      }
      try {
        const permission = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (!disposed && permission.state === 'granted') {
          void grantRef.current();
        }
      } catch {
        // Permission query unsupported; the panel retries on its own focus.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };

    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [status]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col gap-3 px-4 py-5">
      <header>
        <h1 className="comic-title text-3xl leading-none">RIFF!</h1>
        <p className="mt-1 text-sm font-black tracking-[0.12em] uppercase">
          Quyền micro
        </p>
      </header>

      <Card className="comic-panel border-2 border-foreground bg-card ring-0">
        <CardHeader className="gap-1">
          <CardTitle className="flex items-center gap-2 text-xl leading-tight">
            <Mic aria-hidden="true" className="size-5" />
            Ghi giọng để nghe lại
          </CardTitle>
          <p className="text-sm font-bold leading-snug">
            Riff ghi giọng bạn để nghe lại; bản ghi chỉ nằm trên máy, không gửi đi.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Chrome sẽ hỏi quyền micro một lần cho extension Riff. Cấp quyền
            xong, tab này tự đóng và Riff thu ngay — không cần bấm lại.
          </p>
          <p className="rounded-lg border-2 border-foreground bg-muted/50 px-2 py-1.5 text-[11px] font-bold">
            Riff tắt khử vọng, khử ồn và tự tăng âm lượng để nghe đúng giọng
            thật của bạn.
          </p>
          <p className="text-[11px] font-bold text-muted-foreground">
            Bản ghi chỉ tồn tại trong phiên luyện; đóng panel là mất, không lưu
            vào bộ nhớ extension.
          </p>

          <Button
            aria-label="Cho phép Riff dùng micro"
            className="h-11 w-full text-xs font-black tracking-[0.1em] uppercase"
            disabled={status === 'requesting' || status === 'granted'}
            onClick={() => {
              void grant();
            }}
            type="button"
          >
            <Mic aria-hidden="true" />
            {status === 'requesting'
              ? 'Đang mở micro…'
              : status === 'granted'
                ? 'Đã cấp quyền'
                : 'Cho phép micro'}
          </Button>
        </CardContent>
      </Card>

      {status === 'granted' ? (
        <Alert className="border-2 border-foreground bg-accent/30">
          <ShieldCheck aria-hidden="true" />
          <AlertTitle className="text-sm font-black">Đã cấp quyền micro</AlertTitle>
          <AlertDescription className="text-sm">
            {detail ? `${detail}. ` : ''}Tab sẽ đóng và Riff thu ngay.
          </AlertDescription>
        </Alert>
      ) : null}

      {status === 'denied' ? (
        <Alert
          className="border-2 border-foreground bg-destructive/10"
          variant="destructive"
        >
          <ShieldAlert aria-hidden="true" />
          <AlertTitle className="text-sm font-black">
            Chrome đã chặn micro
          </AlertTitle>
          <AlertDescription className="space-y-2 text-sm">
            <p>
              Mở Cài đặt trang, chọn Cho phép ở mục Micro, rồi quay lại panel và
              bấm Ghi âm lại. Riff sẽ không hỏi lại liên tục.
            </p>
            <Button
              className="h-9 w-full text-[11px] font-black tracking-[0.08em] uppercase"
              onClick={openSiteSettings}
              type="button"
              variant="secondary"
            >
              Mở cài đặt micro của extension
            </Button>
            {settingsError ? (
              <p className="text-[11px] font-bold text-destructive" role="alert">
                {settingsError}
              </p>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {status === 'not-found' ? (
        <Alert className="border-2 border-foreground bg-secondary/40">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle className="text-sm font-black">
            Không tìm thấy micro
          </AlertTitle>
          <AlertDescription className="space-y-2 text-sm">
            <p>
              Kiểm tra micro đã cắm hoặc đã bật trong hệ điều hành, rồi thử lại.
            </p>
            <Button
              className="h-9 w-full text-[11px] font-black tracking-[0.08em] uppercase"
              onClick={() => {
                void grant();
              }}
              type="button"
              variant="secondary"
            >
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {status === 'failed' ? (
        <Alert
          className="border-2 border-foreground bg-destructive/10"
          variant="destructive"
        >
          <ShieldAlert aria-hidden="true" />
          <AlertTitle className="text-sm font-black">
            Không mở được micro
          </AlertTitle>
          <AlertDescription className="space-y-2 text-sm">
            <p>Thử lại. Nếu vẫn lỗi, kiểm tra micro trong cài đặt hệ thống.</p>
            {error ? (
              <p className="font-mono text-[11px] break-all opacity-80">{error}</p>
            ) : null}
            <Button
              className="h-9 w-full text-[11px] font-black tracking-[0.08em] uppercase"
              onClick={() => {
                void grant();
              }}
              type="button"
              variant="secondary"
            >
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Button
        className="h-9 w-full text-[11px] font-black tracking-[0.08em] uppercase"
        onClick={closeThisPage}
        type="button"
        variant="outline"
      >
        Đóng trang
      </Button>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MicPermissionPage />
  </React.StrictMode>,
);
