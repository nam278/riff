import { useEffect, useState } from 'react';
import { Eye, EyeOff, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { AI_PROVIDERS, type AiUsageMeter } from '@/lib/ai';
import { cn } from '@/lib/utils';

import {
  aiFailureCopy,
  aiModelPrice,
  effortLabel,
  manualEndpointErrorCopy,
  usageMeterCopy,
  usageMeterLabel,
} from '../copy';
import { aiSettingsView } from '../settings-view';
import { useAiSettings } from '../hooks/useAiSettings';

const PROVIDER_ITEMS = AI_PROVIDERS.map((provider) => ({
  value: provider.id,
  label: provider.label,
}));

const METERS = ['rolling', 'weekly', 'monthly'] as const;

function UsageMeterRow({
  meterKey,
  meter,
}: {
  meterKey: (typeof METERS)[number];
  meter: AiUsageMeter;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
        <span>{usageMeterLabel(meterKey)}</span>
        <span
          className={cn(
            meter.status === 'rate-limited' && 'text-destructive',
          )}
        >
          {usageMeterCopy(meter)}
        </span>
      </div>
      <Progress
        aria-label={`Đã dùng ${usageMeterLabel(meterKey)}: ${meter.percent}%`}
        className={cn(
          'h-2 gap-0',
          '[&_[data-slot=progress-track]]:h-2 [&_[data-slot=progress-track]]:border-2 [&_[data-slot=progress-track]]:border-foreground',
          '[&_[data-slot=progress-track]]:bg-muted [&_[data-slot=progress-indicator]]:bg-primary',
        )}
        max={100}
        value={meter.percent}
      />
    </div>
  );
}

/** Settings → AI: provider, key, model, effort and Go usage (ticket #33). */
export function AiSettingsSection({
  onClearCache,
}: {
  onClearCache: () => Promise<void>;
}) {
  const ai = useAiSettings();
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [manualId, setManualId] = useState('');
  const [endpointDraft, setEndpointDraft] = useState('');
  const [cacheBusy, setCacheBusy] = useState(false);

  useEffect(() => {
    setEndpointDraft(ai.manualBaseUrl);
  }, [ai.manualBaseUrl]);

  useEffect(() => {
    if (ai.isManual) {
      setManualId(ai.modelId);
    }
  }, [ai.isManual, ai.modelId]);

  const efforts = ai.selectedModel?.efforts ?? [];
  const manualModel =
    ai.modelsStatus === 'ready' &&
    ai.modelId.trim().length > 0 &&
    !ai.models.some((model) => model.id === ai.modelId);
  const view = aiSettingsView({
    isManual: ai.isManual,
    modelsStatus: ai.modelsStatus,
    modelCount: ai.models.length,
    effortCount: efforts.length,
  });
  const usageMeters = METERS.flatMap((key) => {
    const meter = ai.usage?.[key] ?? null;
    return meter === null ? [] : [{ key, meter }];
  });

  const saveKey = async () => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      await ai.saveKey(keyDraft);
      setKeyDraft('');
      setShowKey(false);
    } catch {
      setKeyError('Không lưu được key vào storage. Thử lại.');
    } finally {
      setKeyBusy(false);
    }
  };

  const deleteKey = async () => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      await ai.deleteKey();
      setKeyDraft('');
    } catch {
      setKeyError('Không xoá được key. Thử lại.');
    } finally {
      setKeyBusy(false);
    }
  };

  const useManualModel = () => {
    if (manualId.trim().length === 0) {
      return;
    }
    ai.chooseModel(manualId);
  };

  const saveEndpoint = async () => {
    const result = await ai.saveManualBaseUrl(endpointDraft);
    if (result.ok) {
      toast.success('Đã lưu endpoint tự cấu hình.');
    }
  };

  const clearCache = async () => {
    setCacheBusy(true);
    try {
      await onClearCache();
      toast.success('Đã xoá cache bản dịch AI.');
    } catch {
      toast.error('Không xoá được cache AI — thử lại.');
    } finally {
      setCacheBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-1.5">
        <Label className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
          Provider
        </Label>
        <Select
          items={PROVIDER_ITEMS}
          onValueChange={(value) => {
            if (typeof value === 'string') {
              ai.selectProvider(value);
            }
          }}
          value={ai.providerId}
        >
          <SelectTrigger
            aria-label="AI provider"
            className="w-full border-2 border-foreground font-bold"
            size="sm"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AI_PROVIDERS.map((provider) => (
              <SelectItem key={provider.id} value={provider.id}>
                {provider.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {ai.isManual ? (
        <div className="flex flex-col gap-1.5">
          <Label
            className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase"
            htmlFor="ai-base-url"
          >
            Base URL
          </Label>
          <div className="flex items-center gap-1">
            <Input
              aria-label="Base URL của endpoint AI"
              autoComplete="off"
              className="h-7 border-2 border-foreground text-sm font-bold"
              id="ai-base-url"
              onChange={(event) => setEndpointDraft(event.target.value)}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              value={endpointDraft}
            />
            <Button
              disabled={
                ai.manualSaveBusy || endpointDraft.trim().length === 0
              }
              onClick={() => void saveEndpoint()}
              size="xs"
              type="button"
            >
              Lưu endpoint
            </Button>
          </div>
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Client tự nối <code>/chat/completions</code>. HTTPS bắt buộc; HTTP
            chỉ dùng được với localhost/127.0.0.1. Quyền chỉ xin cho origin của
            endpoint này.
          </p>
          {manualEndpointErrorCopy(ai.manualSaveError) ? (
            <p className="text-[10px] leading-snug font-bold text-destructive">
              {manualEndpointErrorCopy(ai.manualSaveError)}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase"
            htmlFor="ai-key"
          >
            API key
          </Label>
          {ai.keyConfigured ? (
            <Badge
              className="border-2 border-foreground bg-secondary text-[10px] font-black text-secondary-foreground"
              variant="secondary"
            >
              Đã lưu
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Input
            aria-label={`API key ${ai.providerLabel}`}
            autoComplete="off"
            className="h-7 border-2 border-foreground text-sm font-bold"
            id="ai-key"
            onChange={(event) => setKeyDraft(event.target.value)}
            placeholder={
              ai.keyConfigured
                ? 'Dán key mới để thay key đã lưu'
                : ai.isManual
                  ? 'Dán key nếu endpoint cần (tuỳ chọn)'
                  : `Dán API key ${ai.providerLabel}`
            }
            spellCheck={false}
            type={showKey ? 'text' : 'password'}
            value={keyDraft}
          />
          <Button
            aria-label={showKey ? 'Ẩn API key' : 'Hiện API key'}
            onClick={() => setShowKey((visible) => !visible)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            {showKey ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
          <Button
            disabled={keyDraft.trim().length === 0 || keyBusy}
            onClick={() => void saveKey()}
            size="xs"
            type="button"
          >
            Lưu
          </Button>
          {ai.keyConfigured ? (
            <Button
              aria-label="Xoá API key"
              disabled={keyBusy}
              onClick={() => void deleteKey()}
              size="icon-sm"
              type="button"
              variant="destructive"
            >
              <Trash2 aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {ai.keyReadFailed ? (
          <p className="text-[10px] leading-snug font-bold text-destructive">
            Không đọc được key đã lưu. Đóng rồi mở lại Cài đặt để thử lại.
          </p>
        ) : (
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            {ai.keyConfigured
              ? 'Key đã được lưu trên máy. Nhập key mới nếu muốn thay.'
              : ai.isManual
                ? 'Key tuỳ chọn: local server có thể không cần. Có key thì gửi dạng Bearer.'
                : `Chưa có key. Lấy key từ ${ai.providerLabel} rồi dán vào đây.`}
          </p>
        )}
        {keyError ? (
          <p className="text-[10px] leading-snug font-bold text-destructive">
            {keyError}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
            Model
          </Label>
          {view.showCatalog && ai.modelsStatus === 'ready' ? (
            <Button
              aria-label="Tải lại danh sách model"
              onClick={ai.refreshModels}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        {ai.isManual ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <Input
                aria-label="Model ID tự cấu hình"
                autoComplete="off"
                className="h-7 border-2 border-foreground text-sm font-bold"
                onChange={(event) => setManualId(event.target.value)}
                placeholder="model-id"
                spellCheck={false}
                value={manualId}
              />
              <Button
                disabled={manualId.trim().length === 0}
                onClick={useManualModel}
                size="xs"
                type="button"
              >
                Dùng
              </Button>
            </div>
            <p className="text-[10px] leading-snug font-bold text-muted-foreground">
              Provider tự cấu hình không có catalog; nhập đúng Model ID mà
              endpoint chấp nhận.
            </p>
          </div>
        ) : null}

        {!ai.isManual &&
        (ai.modelsStatus === 'loading' || ai.modelsStatus === 'idle') ? (
          <p className="text-[11px] font-bold text-muted-foreground">
            Đang tải danh sách model…
          </p>
        ) : null}

        {!ai.isManual &&
        ai.modelsStatus === 'ready' &&
        ai.models.length > 0 ? (
          <Select
            items={ai.modelOptions.map((model) => ({
              value: model.id,
              label: model.name,
            }))}
            onValueChange={(value) => {
              if (typeof value === 'string') {
                ai.chooseModel(value);
              }
            }}
            value={ai.modelId}
          >
            <SelectTrigger
              aria-label="AI model"
              className="w-full border-2 border-foreground font-bold"
              size="sm"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ai.modelOptions.map((model) => (
                <SelectItem
                  className="items-start whitespace-normal"
                  key={model.id}
                  value={model.id}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{model.name}</span>
                    <span className="text-[10px] font-bold text-muted-foreground">
                      {aiModelPrice(model)}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {!ai.isManual && ai.modelsStatus === 'error' ? (
          <p className="text-[10px] leading-snug font-bold text-destructive">
            {aiFailureCopy(ai.modelsError ?? 'failed', ai.providerLabel)}
          </p>
        ) : null}

        {!ai.isManual &&
        ai.modelsStatus === 'ready' &&
        ai.models.length === 0 ? (
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Catalog không trả về model chat. Nhập ID thủ công hoặc thử lại.
          </p>
        ) : null}

        {!ai.isManual && ai.selectedModel ? (
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            {aiModelPrice(ai.selectedModel)}
            {manualModel ? ' · ID thủ công' : ''}
          </p>
        ) : null}

        {view.showModelIdInput ? (
          <div className="flex items-center gap-1">
            <Input
              aria-label="Model ID thủ công"
              autoComplete="off"
              className="h-7 border-2 border-foreground text-sm font-bold"
              onChange={(event) => setManualId(event.target.value)}
              placeholder="model-id"
              spellCheck={false}
              value={manualId}
            />
            <Button
              disabled={manualId.trim().length === 0}
              onClick={useManualModel}
              size="xs"
              type="button"
            >
              Dùng
            </Button>
            <Button
              onClick={ai.refreshModels}
              size="xs"
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        ) : null}
      </div>

      {view.showEffort ? (
        <div className="flex flex-col gap-1.5">
          <Label className="text-[11px] font-black tracking-[0.08em] text-muted-foreground uppercase">
            Mức suy luận
          </Label>
          <ToggleGroup
            aria-label="AI effort"
            className="comic-shadow-sm w-full rounded-lg border-2 border-foreground bg-card p-0.5"
            onValueChange={(values) => {
              const next = values[0];
              if (next !== undefined) {
                ai.chooseEffort(next);
              }
            }}
            value={ai.effort.length > 0 ? [ai.effort] : []}
          >
            {efforts.map((effort) => (
              <ToggleGroupItem
                className="h-7 flex-1 rounded-md px-1 text-[11px] font-black data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                key={effort}
                value={effort}
              >
                {effortLabel(effort)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {efforts.includes('none') ? (
            <p className="text-[10px] font-bold text-muted-foreground">
              Tắt = không thinking, dịch nhanh hơn; chất lượng có thể giảm.
            </p>
          ) : null}
        </div>
      ) : null}

      {view.showUsage ? (
      <div className="flex flex-col gap-1.5 rounded-lg border-2 border-foreground/20 bg-muted/40 p-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-black tracking-[0.08em] uppercase">
            Usage
          </p>
          <Button
            disabled={!ai.keyConfigured || ai.usageStatus === 'loading'}
            onClick={ai.refreshUsage}
            size="xs"
            type="button"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" />
            Kiểm tra key
          </Button>
        </div>

        {!ai.keyConfigured ? (
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Lưu key để xem giới hạn 5 giờ, tuần và tháng của {ai.providerLabel}.
          </p>
        ) : ai.usageStatus === 'loading' ? (
          <p className="text-[10px] font-bold text-muted-foreground">
            Đang kiểm tra key…
          </p>
        ) : ai.usageStatus === 'error' ? (
          <div className="flex flex-col gap-1">
            <p className="text-[10px] leading-snug font-bold text-destructive">
              {aiFailureCopy(ai.usageError ?? 'failed', ai.providerLabel)}
            </p>
            <Button
              className="self-start"
              onClick={ai.refreshUsage}
              size="xs"
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        ) : usageMeters.length === 0 ? (
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Provider này không trả về số liệu usage. Key vẫn dùng được nếu
            model chạy.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {usageMeters.map(({ key, meter }) => (
              <UsageMeterRow key={key} meter={meter} meterKey={key} />
            ))}
          </div>
        )}
      </div>

      ) : null}

      <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-foreground/20 bg-muted/40 p-2">
        <div className="min-w-0">
          <p className="text-[11px] font-black tracking-[0.08em] uppercase">
            Cache bản dịch
          </p>
          <p className="text-[10px] leading-snug font-bold text-muted-foreground">
            Xoá bản dịch AI đã lưu cho mọi video trên máy này.
          </p>
        </div>
        <Button
          aria-label="Xoá cache bản dịch AI"
          disabled={cacheBusy}
          onClick={() => {
            void clearCache();
          }}
          size="xs"
          type="button"
          variant="destructive"
        >
          <Trash2 aria-hidden="true" />
          Xoá cache
        </Button>
      </div>

      <p className="rounded-md border-2 border-foreground/30 bg-muted/60 px-2 py-1.5 text-[10px] leading-snug font-bold text-muted-foreground">
        Key và system prompt tuỳ chỉnh chỉ lưu trong chrome.storage.local trên
        máy này, không đồng bộ và không được mã hoá — ai mở được profile Chrome
        có thể đọc chúng. Chỉ khi bật nguồn dịch AI, câu đang chọn, câu trước đó
        làm ngữ cảnh, các câu đang thấy và tối đa 3 câu kế tiếp trong panel
        hoặc trên thanh phụ đề (một request batch) mới được gửi tới{' '}
        {ai.providerLabel}; prompt
        `/btw` tuỳ chỉnh được gửi
        cùng mỗi request
        `/btw`.
        {ai.providerNote ? ` ${ai.providerNote}` : ''}
      </p>

      {ai.isManual ? (
        <p className="rounded-md border-2 border-foreground/30 bg-muted/60 px-2 py-1.5 text-[10px] leading-snug font-bold text-muted-foreground">
          Base URL và key (nếu có) chỉ lưu trên máy này. Request đi thẳng tới
          origin bạn đã cấp quyền; đổi endpoint sẽ xoá key manual cũ để không
          gửi credential sang host mới.
        </p>
      ) : null}
    </div>
  );
}
