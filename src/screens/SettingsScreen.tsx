import { useMemo, useRef, useState } from 'react';
import { paidSinceAnchor } from '../lib/kontoBalance';
import { Screen } from '../components/Screen';
import { FEATURE_REMINDERS } from '../lib/features';
import { useLiveQuery } from 'dexie-react-hooks';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { Segmented, SelectField, SwitchField } from '../components/form';
import { useKontoState } from '../components/konto/KontoSheet';
import { KontoSetup } from '../components/konto/KontoTile';
import { t } from '../lib/kontoTexts';
import { openWalkthrough } from '../lib/walkthroughBus';
import { ChevronRight } from '../components/Icons';
import { BalanceField, BufferField, PlanSalaryField, RoundingField, SpielgeldField } from '../components/konto/KontoParts';
import { setHasAccount } from '../db/kontoActions';
import { openPlan } from '../lib/planBus';
import { openPolster } from '../lib/polsterBus';
import { useKonto } from '../db/useKonto';
import { readCountryRaw, writeCountry, writeKonto } from '../db/settings';
import { browserLanguages, CURRENCIES, CURRENCY_LABEL, countryForCurrency, currencyOf, DEFAULT_COUNTRY, type Currency } from '../lib/country';
import { InfoTip } from '../components/InfoTip';
import { Logo } from '../components/Logo';
import { ImportSheet } from '../components/ImportSheet';
import { useToast } from '../components/Toast';
import { traceImport } from '../lib/importTrace';
import {
  BackupError,
  backupFileName,
  exportBackup,
  importBackup,
  lastImport,
  markExported,
  readBackupFile,
  undoLastImport,
  writeMonthStart,
  type BackupFile,
} from '../db/backup';
import { db } from '../db/db';
import { downloadJson } from '../lib/download';
import { deletePositionPermanently, restorePosition } from '../db/repo';
import { archivedPeriod, archivedPositions, currentPlan, positionUsage } from '../lib/calc';
import { formatDate, formatEUR } from '../lib/format';
import { periodLabel } from '../lib/period';
import { useThemePref, type ThemePref } from '../lib/theme';
import { MONTH_START_CHOICES, monthStartLabel, toMonthStart } from '../lib/activeMonth';
import { useActiveMonth, useMonthStart } from '../lib/useToday';
import { versionLabel } from '../lib/version';
import type { Dataset, Position } from '../lib/types';

function deleteText(usage: { payments: number; oneOffs: number }): string {
  const parts = [];
  if (usage.payments) parts.push(usage.payments === 1 ? '1 Zahlung' : `${usage.payments} Zahlungen`);
  if (usage.oneOffs) parts.push(usage.oneOffs === 1 ? '1 Einmalbetrag' : `${usage.oneOffs} Einmalbeträge`);
  return parts.length ? `Dabei werden auch ${parts.join(' und ')} gelöscht.` : 'Es gibt keine Zahlungen dazu.';
}

export function SettingsScreen({ ds }: { ds: Dataset }) {
  const today = useActiveMonth();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Position | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const archived = archivedPositions(ds);
  const categoryName = (id: string) => ds.categories.find((c) => c.id === id)?.name ?? '';

  return (
    <Screen name="einstellungen" className="mx-auto w-full max-w-[1100px] px-4 pb-8 lg:px-8">
      <header className="py-3 lg:py-6">
        <h1 className="flex h-11 items-center text-[20px] font-semibold tracking-tight text-ink lg:text-[24px]">Einstellungen</h1>
      </header>

      <div className="flex max-w-2xl flex-col gap-6">
        <AppearanceSection />
        <MonthSection />
        <SalarySection />
        <KontoSection ds={ds} />
        <CountrySection />

        <section aria-labelledby="archive-title">
          <h2 id="archive-title" className="section-title mb-2 px-1">
            Archiv
          </h2>
          {archived.length === 0 ? (
            <div className="glass px-4 py-5 text-[14px] text-ink-mute">
              Keine archivierten Positionen. Archivieren geht in „Positionen“ per Wischen nach links oder über das ⋯-Menü.
            </div>
          ) : (
            <ul className="glass divide-y divide-line" data-testid="archive-list">
              {archived.map((p) => {
                const plan = currentPlan(p, today)!;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-position={p.id}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink">{p.name}</span>
                      <span className="block text-[13px] text-ink-mute">
                        {categoryName(p.categoryId)} · <span className="num">{formatEUR(plan.amount)}</span> · archiviert seit{' '}
                        {periodLabel(archivedPeriod(p)!)}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await restorePosition(db, p.id, today);
                          toast({ message: `„${p.name}“ ist ab ${periodLabel(today)} wieder aktiv` });
                        }}
                        className="focus-ring h-11 rounded-xl border border-edge bg-field px-3 text-[14px] font-medium text-ink hover:border-zinc-300"
                      >
                        Wiederherstellen
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          trigger.current = e.currentTarget;
                          setConfirm(p);
                        }}
                        className="focus-ring h-11 rounded-xl px-3 text-[14px] font-medium text-over hover:bg-over-soft"
                      >
                        Löschen
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <BackupSection ds={ds} />

        {FEATURE_REMINDERS && (
          <section aria-labelledby="later-title">
            <h2 id="later-title" className="section-title mb-2 px-1">
              Erinnerungen
            </h2>
            <div className="glass px-4 py-5 text-[14px] text-ink-mute">
              Kommt in Phase 4: Erinnerungen verwalten, CSV-Export, Backup-Erinnerung.
            </div>
          </section>
        )}
      </div>

      <p className="mt-10 text-center text-[12px] text-ink-mute" data-testid="app-version">
        {versionLabel()}
      </p>

      {confirm && (
        <ConfirmSheet
          title={`„${confirm.name}“ endgültig löschen?`}
          confirmLabel="Endgültig löschen"
          returnFocusTo={trigger.current}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const name = confirm.name;
            setConfirm(null);
            await deletePositionPermanently(db, confirm.id);
            toast({ message: `„${name}“ gelöscht` });
          }}
        >
          <p>
            {deleteText(positionUsage(ds, confirm.id))} Das kann nicht rückgängig gemacht werden und fehlt danach auch in
            den Grafiken.
          </p>
        </ConfirmSheet>
      )}
    </Screen>
  );
}

function BackupSection({ ds }: { ds: Dataset }) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; fileName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastBackup = useLiveQuery(() => db.meta.get('lastBackupAt'), []);
  const last = useLiveQuery(() => lastImport(db), []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setPending({ backup: await readBackupFile(file), fileName: file.name });
    } catch (err) {
      setError(err instanceof BackupError ? err.message : 'Die Datei konnte nicht gelesen werden.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function undo() {
    if (await undoLastImport(db)) toast({ message: 'Import rückgängig gemacht' });
  }

  return (
    <section aria-labelledby="backup-title">
      <div className="mb-2 flex items-center px-1">
        <h2 id="backup-title" className="section-title">
          Sicherung
        </h2>
        <InfoTip label="Erklärung: Sicherung" title="Sicherung" className="-my-3 -ml-1.5" testId="backup-info">
          <p>Deine Daten liegen nur auf diesem Gerät. Mit einer Sicherung holst du sie zurück. Das geht auch auf einem anderen Gerät.</p>
        </InfoTip>
      </div>
      <div className="glass flex flex-col gap-3 p-4" data-testid="backup-section">
        <p className="text-[13px] text-ink-mute" data-testid="last-backup">
          {lastBackup ? `Letzte Sicherung: ${formatDate(lastBackup.value as string)}` : 'Noch keine Sicherung exportiert.'}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={async () => {
              downloadJson(await exportBackup(db), backupFileName());
              await markExported(db);
              toast({ message: 'Sicherung gespeichert' });
            }}
            className="focus-ring h-11 rounded-xl sm:flex-1 bg-accent px-4 text-[15px] font-semibold text-white hover:bg-accent-hover"
          >
            Sicherung exportieren
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="focus-ring h-11 rounded-xl sm:flex-1 border border-edge bg-field px-4 text-[15px] font-medium text-ink hover:border-zinc-300"
          >
            Sicherung importieren
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="backup-file"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        {error && (
          <p role="alert" className="rounded-xl bg-over-soft px-3 py-2 text-[14px] text-over">
            {error}
          </p>
        )}
        {last && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[13px] text-ink-mute">
            <span className="flex-1">
              Letzter Import ({last.mode === 'merge' ? 'zusammengeführt' : 'ersetzt'}) am {formatDate(last.at)}
            </span>
            <button
              type="button"
              onClick={() => void undo()}
              className="focus-ring h-11 rounded-xl px-3 text-[14px] font-medium text-accent-ink hover:bg-accent-soft"
            >
              Import rückgängig machen
            </button>
          </div>
        )}
      </div>

      {pending && (
        <ImportSheet
          ds={ds}
          backup={pending.backup}
          fileName={pending.fileName}
          onClose={() => setPending(null)}
          onImport={async (mode) => {
            const backup = pending.backup;
            setPending(null);
            setError(null);
            try {
              await importBackup(db, backup, mode);
            } catch (err) {
              traceImport('import-failed', { error: String(err) });
              setError(err instanceof BackupError ? err.message : 'Import fehlgeschlagen. Es wurde nichts geändert.');
              console.error(err);
              return;
            }
            // chip-polster-ziel: 4 s at most – it lies over the screen; a tap or swipe closes it earlier
            toast({ message: 'Sicherung importiert', actionLabel: 'Rückgängig', onAction: () => void undo(), durationMs: 4000 });
          }}
        />
      )}
    </section>
  );
}

const THEME_HINT: Record<ThemePref, string> = {
  system: 'Folgt deinem Gerät: hell oder dunkel, je nach Systemeinstellung.',
  light: 'Immer hell, auch wenn dein Gerät dunkel ist.',
  dark: 'Immer dunkel, angenehm am Abend.',
};

/** „Neuer Monat beginnt am“: stored in the database (meta) and carried by backups. */
function MonthSection() {
  const start = useMonthStart();
  const active = useActiveMonth();
  return (
    <section aria-labelledby="month-title">
      <h2 id="month-title" className="section-title mb-2 px-1">
        Monat
      </h2>
      <div className="glass flex flex-col gap-2 p-4" data-testid="month-settings">
        <SelectField
          label="Neuer Monat beginnt am"
          value={String(start)}
          onChange={(v) => void writeMonthStart(db, toMonthStart(v === 'last' ? 'last' : Number(v)))}
          options={MONTH_START_CHOICES.map((c) => ({ value: String(c), label: monthStartLabel(c) }))}
          info={`Ab diesem Tag öffnet Erbse schon den Folgemonat. Praktisch, wenn dein Gehalt am Monatsende kommt. ${t('salary.rule')}`}
        />
        <p className="px-1 text-[13px] text-ink-mute" data-testid="active-month">
          Aktiver Monat: <span className="font-semibold text-ink-soft">{periodLabel(active)}</span>
        </p>
      </div>
    </section>
  );
}

/**
 * „Gehalt“ (gehalt-zum-planen): „Gehalt zum Planen“ – the salary of every month without an entry. Stored with
 * the Fixkostenkonto settings (meta), carried by backups; a backup without it reads as not set.
 */
function SalarySection() {
  const { settings } = useKonto();
  return (
    <section aria-labelledby="salary-title" id="gehalt">
      <h2 id="salary-title" className="section-title mb-2 px-1">
        {t('settings.salary.title')}
      </h2>
      <div className="glass flex flex-col gap-2 p-4" data-testid="salary-settings">
        <PlanSalaryField planSalary={settings.planSalary} />
      </div>
    </section>
  );
}

/** Light, dark or "System"; stored per device, not in backups. */
function AppearanceSection() {
  const [theme, setTheme] = useThemePref();
  return (
    <section aria-labelledby="appearance-title">
      <h2 id="appearance-title" className="section-title mb-2 px-1">
        Darstellung
      </h2>
      <div className="glass flex flex-col gap-3 p-4" data-testid="appearance">
        <Segmented<ThemePref>
          label="Design"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Hell' },
            { value: 'dark', label: 'Dunkel' },
          ]}
          info={THEME_HINT[theme]}
        />
        <div className="flex items-center gap-3 border-t border-line px-1 pt-3">
          <Logo size={44} />
          <p className="text-[15px] font-semibold text-ink">Erbse wie eine App öffnen</p>
          <InfoTip label="Erklärung: Erbse wie eine App öffnen" title="Erbse wie eine App öffnen" className="-my-3 -ml-2 shrink-0" testId="install-info">
            <p>Tippe in Safari auf Teilen, dann auf „Zum Home-Bildschirm“.</p>
          </InfoTip>
        </div>
      </div>
    </section>
  );
}

/**
 * Fixkostenkonto: the switch with a visible sentence for each state; when on, a summary (balance and
 * since when, standing order, rounding) and „Einrichtung ändern“, which opens the setup again.
 */
function KontoSection({ ds }: { ds: Dataset }) {
  const { settings } = useKonto();
  const active = useActiveMonth();
  const state = useKontoState(ds, active);
  const [setup, setSetup] = useState(false);
  const paidSince = useMemo(() => paidSinceAnchor(ds, settings), [ds, settings]);
  return (
    <section aria-labelledby="konto-title">
      <h2 id="konto-title" className="section-title mb-2 px-1">
        {t('settings.title')}
      </h2>
      <div className="glass flex flex-col gap-4 p-4" data-testid="konto-settings">
        <SwitchField
          label={t('settings.switch')}
          checked={settings.enabled}
          onChange={(v) => void writeKonto(db, { enabled: v, ...(v ? {} : { inviteDismissed: true }) })}
          hint={<span data-testid="konto-enabled-text">{t(settings.enabled ? 'settings.on' : 'settings.off')}</span>}
          info={t('settings.info')}
          testId="konto-enabled"
        />
        {settings.enabled && (
          <>
            {settings.setupDone && (
              <div className="flex flex-col gap-4 border-t border-line pt-3" data-testid="konto-summary">
                {/* „Eigenes Konto für Fixkosten“: only the texts change (Aufs Fixkostenkonto / Zur Seite legen) */}
                <Segmented<'yes' | 'no'>
                  label={t('settings.account')}
                  value={settings.hasAccount === false ? 'no' : 'yes'}
                  onChange={(v) => void setHasAccount(db, v === 'yes')}
                  options={[
                    { value: 'yes', label: t('settings.account.yes') },
                    { value: 'no', label: t('settings.account.no') },
                  ]}
                />
                <div>
                  <BalanceField balance={state.balance} testId="konto-balance" />
                  {/* rücklage-quelle-und-ring: the field shows today's pot – how many bills it paid since the Stand */}
                  <div className="relative mt-1 flex min-h-11 items-center pr-11">
                    <p className="px-1 text-[13px] text-ink-mute" data-testid="konto-summary-asof" data-paid={paidSince}>
                      {paidSince === 0 ? t('settings.current') : paidSince === 1 ? t('settings.current.one') : t('settings.current.more', { n: paidSince })}
                    </p>
                    <InfoTip label={t('settings.current.info.label')} title={t('settings.balance')} className="absolute right-0 top-0" testId="konto-summary-info">
                      {t('settings.current.info')}
                    </InfoTip>
                  </div>
                </div>
                <SpielgeldField spielgeld={settings.spielgeld} />
                <BufferField settings={settings} />
                <RoundingField settings={settings} />
                <button
                  type="button"
                  onClick={(e) => openPlan({ returnFocusTo: e.currentTarget })}
                  className="focus-ring -mx-1 flex min-h-12 items-center justify-between gap-3 rounded-xl border-t border-line px-1 pt-3 text-left text-[15px] font-semibold text-ink"
                  data-testid="settings-open-plan"
                >
                  {t('month.plan')}
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-mute" aria-hidden="true" />
                </button>
                {/* polster-ziel: „Polster ›“ opens „Dein Polster“ */}
                <button
                  type="button"
                  onClick={(e) => openPolster({ returnFocusTo: e.currentTarget })}
                  className="focus-ring -mx-1 flex min-h-12 items-center justify-between gap-3 rounded-xl border-t border-line px-1 pt-3 text-left text-[15px] font-semibold text-ink"
                  data-testid="settings-open-polster"
                >
                  {t('settings.cushion')}
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-mute" aria-hidden="true" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSetup(true)}
              className="focus-ring h-11 self-start rounded-xl border border-control-edge bg-control px-4 text-[15px] font-semibold text-accent-ink hover:bg-control-track"
              data-testid="konto-setup-edit"
            >
              {settings.setupDone ? t('settings.edit') : t('status.setup')}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => openWalkthrough()}
          className="focus-ring -mx-1 -mb-1 flex min-h-12 items-center justify-between gap-3 rounded-xl border-t border-line px-1 pt-3 text-left text-[15px] font-semibold text-ink"
          data-testid="settings-walkthrough"
        >
          {t('settings.walkthrough')}
          <ChevronRight className="h-5 w-5 shrink-0 text-ink-mute" aria-hidden="true" />
        </button>
      </div>
      {setup && (
        <KontoSetup
          ds={ds}
          active={active}
          restart
          onClose={() => setSetup(false)}
          onDone={() => {
            setSetup(false);
            window.location.hash = '#monat';
          }}
        />
      )}
    </section>
  );
}

/**
 * Währung: Euro or Schweizer Franken. The internal country (number format, templates) follows from it
 * and the browser language (src/lib/country.ts). Stored in meta, carried by backups.
 */
function CountrySection() {
  const stored = useLiveQuery(() => readCountryRaw(db), []);
  const currency = currencyOf(stored ?? DEFAULT_COUNTRY);
  return (
    <section aria-labelledby="country-title">
      <h2 id="country-title" className="section-title mb-2 px-1">
        Währung
      </h2>
      <div className="glass flex flex-col gap-2 p-4" data-testid="country-settings">
        <Segmented<Currency>
          label="Währung"
          value={currency}
          onChange={(c) => {
            if (c !== currency) void writeCountry(db, countryForCurrency(c, browserLanguages()));
          }}
          options={CURRENCIES.map((c) => ({ value: c, label: CURRENCY_LABEL[c] }))}
          gridClass="grid-cols-1 sm:grid-cols-2"
        />
      </div>
    </section>
  );
}
