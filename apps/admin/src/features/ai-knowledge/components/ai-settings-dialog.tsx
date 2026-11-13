'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  DatabaseZap,
  HelpCircle,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Sliders,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/action-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  getAiSettings,
  reindexAllKnowledgeDocuments,
  updateAiSettings,
} from '../services/ai-knowledge-service';

interface AiSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SettingInfoKey =
  | 'idempotencyTtlDays'
  | 'leaseDurationSeconds'
  | 'contextHistoryLimit'
  | 'temperature'
  | 'chunkSize'
  | 'chunkOverlap'
  | 'similarityThreshold'
  | 'highTierThreshold'
  | 'topK'
  | 'denseWeight'
  | 'reindexAction';

interface SettingValuesState {
  idempotencyTtlDays: number;
  leaseDurationSeconds: number;
  contextHistoryLimit: number;
  temperature: number;
  chunkSize: number;
  chunkOverlap: number;
  similarityThreshold: number;
  highTierThreshold: number;
  topK: number;
  denseWeight: number;
}

const DEFAULT_SETTINGS_STATE: SettingValuesState = {
  idempotencyTtlDays: 7,
  leaseDurationSeconds: 60,
  contextHistoryLimit: 10,
  temperature: 0.15,
  chunkSize: 900,
  chunkOverlap: 150,
  similarityThreshold: 0.45,
  highTierThreshold: 0.7,
  topK: 5,
  denseWeight: 0.7,
};

interface FieldDescriptor {
  key: keyof SettingValuesState;
  min: number;
  max: number;
  step?: string;
}

const GENERAL_FIELDS: FieldDescriptor[] = [
  { key: 'idempotencyTtlDays', min: 1, max: 90, step: '1' },
  { key: 'leaseDurationSeconds', min: 10, max: 300, step: '1' },
  { key: 'contextHistoryLimit', min: 2, max: 50, step: '1' },
  { key: 'temperature', min: 0, max: 1, step: '0.01' },
];

const RAG_FIELDS: FieldDescriptor[] = [
  { key: 'chunkSize', min: 300, max: 2000, step: '50' },
  { key: 'chunkOverlap', min: 0, max: 500, step: '10' },
  { key: 'similarityThreshold', min: 0.2, max: 0.9, step: '0.01' },
  { key: 'highTierThreshold', min: 0.5, max: 0.95, step: '0.01' },
  { key: 'topK', min: 1, max: 15, step: '1' },
  { key: 'denseWeight', min: 0.1, max: 0.95, step: '0.05' },
];

export function AiSettingsDialog({ open, onOpenChange }: AiSettingsDialogProps) {
  const t = useTranslations('aiKnowledge.settings');

  const [activeTab, setActiveTab] = useState<'general' | 'rag'>('general');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [values, setValues] = useState<SettingValuesState>(DEFAULT_SETTINGS_STATE);
  const [initialChunkValues, setInitialChunkValues] = useState({
    chunkSize: DEFAULT_SETTINGS_STATE.chunkSize,
    chunkOverlap: DEFAULT_SETTINGS_STATE.chunkOverlap,
  });

  const [infoKey, setInfoKey] = useState<SettingInfoKey | null>(null);

  useEffect(() => {
    if (!open) return;
    let isCancelled = false;

    async function fetchSettings() {
      setLoading(true);
      setLoadError(null);
      setValidationError(null);
      try {
        const data = await getAiSettings();
        if (!isCancelled) {
          const nextValues: SettingValuesState = {
            idempotencyTtlDays: data.idempotencyTtlDays ?? DEFAULT_SETTINGS_STATE.idempotencyTtlDays,
            leaseDurationSeconds:
              data.leaseDurationSeconds ?? DEFAULT_SETTINGS_STATE.leaseDurationSeconds,
            contextHistoryLimit:
              data.contextHistoryLimit ?? DEFAULT_SETTINGS_STATE.contextHistoryLimit,
            temperature: data.temperature ?? DEFAULT_SETTINGS_STATE.temperature,
            chunkSize: data.chunkSize ?? DEFAULT_SETTINGS_STATE.chunkSize,
            chunkOverlap: data.chunkOverlap ?? DEFAULT_SETTINGS_STATE.chunkOverlap,
            similarityThreshold:
              data.similarityThreshold ?? DEFAULT_SETTINGS_STATE.similarityThreshold,
            highTierThreshold:
              data.highTierThreshold ?? DEFAULT_SETTINGS_STATE.highTierThreshold,
            topK: data.topK ?? DEFAULT_SETTINGS_STATE.topK,
            denseWeight: data.denseWeight ?? DEFAULT_SETTINGS_STATE.denseWeight,
          };
          setValues(nextValues);
          setInitialChunkValues({
            chunkSize: nextValues.chunkSize,
            chunkOverlap: nextValues.chunkOverlap,
          });
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          const msg = err instanceof Error && err.message ? err.message : '__LOAD_ERROR__';
          setLoadError(msg);
        }
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }

    void fetchSettings();
    return () => {
      isCancelled = true;
    };
  }, [open]);

  const handleFieldChange = (key: keyof SettingValuesState, raw: string) => {
    setValidationError(null);
    const parsed = Number(raw);
    setValues((prev) => ({
      ...prev,
      [key]: Number.isFinite(parsed) ? parsed : 0,
    }));
  };

  const handleResetDefaults = () => {
    setValidationError(null);
    setValues(DEFAULT_SETTINGS_STATE);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (values.chunkOverlap >= values.chunkSize) {
      setValidationError(t('validationChunkOrder'));
      setActiveTab('rag');
      return;
    }

    if (values.similarityThreshold >= values.highTierThreshold) {
      setValidationError(t('validationThresholdOrder'));
      setActiveTab('rag');
      return;
    }

    setSaving(true);
    try {
      await updateAiSettings({
        idempotencyTtlDays: Number(values.idempotencyTtlDays),
        leaseDurationSeconds: Number(values.leaseDurationSeconds),
        contextHistoryLimit: Number(values.contextHistoryLimit),
        temperature: Number(values.temperature),
        chunkSize: Number(values.chunkSize),
        chunkOverlap: Number(values.chunkOverlap),
        similarityThreshold: Number(values.similarityThreshold),
        highTierThreshold: Number(values.highTierThreshold),
        topK: Number(values.topK),
        denseWeight: Number(values.denseWeight),
      });
      toast.success(t('saveSuccessToast'));
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('saveErrorToast');
      setValidationError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleReindexAll = async () => {
    setReindexing(true);
    try {
      const result = await reindexAllKnowledgeDocuments();
      setInitialChunkValues({
        chunkSize: values.chunkSize,
        chunkOverlap: values.chunkOverlap,
      });
      toast.success(
        t('reindexSuccessToast', {
          reindexedDocuments: result.reindexedDocuments,
          totalDocuments: result.totalDocuments,
          totalChunks: result.totalChunks,
        }),
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('reindexErrorToast');
      toast.error(msg);
    } finally {
      setReindexing(false);
    }
  };

  const chunkSettingsChanged =
    values.chunkSize !== initialChunkValues.chunkSize ||
    values.chunkOverlap !== initialChunkValues.chunkOverlap;

  const renderSettingField = (field: FieldDescriptor) => {
    const label = t(`fields.${field.key}.label`);
    const unit = t(`fields.${field.key}.unit`);
    const shortDesc = t(`fields.${field.key}.shortDesc`);

    return (
      <Field
        key={field.key}
        className="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5"
      >
        <div className="flex items-start justify-between gap-2">
          <FieldLabel
            htmlFor={field.key}
            className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900 leading-snug"
          >
            <span>{label}</span>
            <button
              type="button"
              aria-label={t('viewInfoAria', { label })}
              onClick={() => setInfoKey(field.key)}
              className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer shrink-0 rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Info className="size-4" />
            </button>
          </FieldLabel>
        </div>

        <div className="mt-1.5 flex flex-col gap-1.5">
          <Input
            id={field.key}
            type="number"
            min={field.min}
            max={field.max}
            step={field.step}
            required
            value={values[field.key]}
            onChange={(e) => handleFieldChange(field.key, e.target.value)}
            disabled={saving || reindexing}
            className="h-9 bg-white font-mono text-sm tabular-nums"
          />
          <span className="text-[11px] font-mono text-slate-500">{unit}</span>
          <p className="text-xs text-slate-600 leading-relaxed">{shortDesc}</p>
        </div>
      </Field>
    );
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Sliders className="size-5 text-blue-600 shrink-0" />
              {t('title')}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              {t('description')}
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2.5">
              <Loader2 className="size-7 animate-spin text-blue-600" />
              <p className="text-sm text-slate-600">{t('loading')}</p>
            </div>
          ) : loadError ? (
            <div className="flex items-center gap-2 p-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              <AlertCircle className="size-4 shrink-0" />
              <p>{loadError === '__LOAD_ERROR__' ? t('loadErrorToast') : loadError}</p>
            </div>
          ) : (
            <form id="ai-settings-form" noValidate onSubmit={handleSubmit} className="space-y-4 pt-1">
              {validationError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  <AlertCircle className="size-4 shrink-0 mt-0.5" />
                  <span>{validationError}</span>
                </div>
              )}

              <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v === 'rag' ? 'rag' : 'general')}
                className="w-full"
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="general" className="text-xs sm:text-[13px] gap-1.5">
                    <Settings2 className="size-3.5 shrink-0" />
                    <span className="truncate">{t('tabGeneral')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="rag" className="text-xs sm:text-[13px] gap-1.5">
                    <DatabaseZap className="size-3.5 shrink-0" />
                    <span className="truncate">{t('tabRag')}</span>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="general" className="pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {GENERAL_FIELDS.map(renderSettingField)}
                  </div>
                </TabsContent>

                <TabsContent value="rag" className="space-y-4 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {RAG_FIELDS.map(renderSettingField)}
                  </div>

                  {chunkSettingsChanged && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                    >
                      <AlertCircle className="size-4 text-amber-600 shrink-0 mt-0.5" />
                      <p className="leading-relaxed font-medium">
                        {t('reindexReminderBanner')}
                      </p>
                    </div>
                  )}

                  {/* Option A: Proactive Re-index All card with Info icon */}
                  <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-[13px] font-semibold text-slate-900">
                          {t('reindexCardTitle')}
                        </h4>
                        <button
                          type="button"
                          aria-label={t('reindexInfoAria')}
                          onClick={() => setInfoKey('reindexAction')}
                          className="text-blue-600 hover:text-blue-800 transition-colors cursor-pointer rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <Info className="size-4" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {t('reindexCardDesc')}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={saving || reindexing}
                      onClick={handleReindexAll}
                      className="shrink-0 gap-1.5 border-blue-300 bg-white text-blue-700 hover:bg-blue-50"
                    >
                      {reindexing ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          {t('reindexingBtn')}
                        </>
                      ) : (
                        <>
                          <RefreshCw className="size-3.5" />
                          {t('reindexBtn')}
                        </>
                      )}
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
            </form>
          )}

          <DialogFooter className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-slate-200">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading || saving || reindexing}
              onClick={handleResetDefaults}
              className="gap-1.5 text-slate-600 hover:text-slate-900 self-start sm:self-auto"
            >
              <RotateCcw className="size-3.5" />
              {t('resetDefaultsBtn')}
            </Button>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving || reindexing}
                onClick={() => onOpenChange(false)}
              >
                {t('cancelBtn')}
              </Button>
              <Button
                type="submit"
                form="ai-settings-form"
                disabled={loading || saving || reindexing}
                className="gap-1.5"
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {t('savingBtn')}
                  </>
                ) : (
                  <>
                    <Save className="size-4" />
                    {t('saveBtn')}
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Info Explainer Dialog */}
      <Dialog open={Boolean(infoKey)} onOpenChange={(isOpen) => !isOpen && setInfoKey(null)}>
        <DialogContent className="max-w-md">
          {infoKey && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <HelpCircle className="size-5 text-blue-600 shrink-0" />
                  {t(`fields.${infoKey}.label`)}
                </DialogTitle>
                <DialogDescription className="pt-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {t('infoDefaultLabel')} {t(`fields.${infoKey}.defaultValue`)}
                  </span>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-2 text-xs sm:text-[13px]">
                <div>
                  <h4 className="font-semibold text-slate-900 mb-1">
                    {t('infoWhatTitle')}
                  </h4>
                  <p className="text-slate-600 leading-relaxed">
                    {t(`fields.${infoKey}.whatIsIt`)}
                  </p>
                </div>

                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                  <h4 className="font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-500 inline-block" />
                    {t('infoWhenTitle')}
                  </h4>
                  <p className="text-slate-600 leading-relaxed">
                    {t(`fields.${infoKey}.whenToAdjust`)}
                  </p>
                </div>

                <div className="p-3 bg-blue-50/50 rounded-lg border border-blue-200/70">
                  <h4 className="font-semibold text-blue-900 mb-1">
                    {t('infoImpactTitle')}
                  </h4>
                  <p className="text-blue-800 leading-relaxed">
                    {t(`fields.${infoKey}.impact`)}
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => setInfoKey(null)}
                >
                  {t('infoUnderstoodBtn')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
