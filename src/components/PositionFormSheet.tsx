import { useMemo, useState } from 'react';
import { db } from '../db/db';
import { changePlan, createPosition, setPositionAccount, updatePositionInfo, type PlanInput } from '../db/repo';
import { defaultAccount } from '../db/migrations';
import { useKonto } from '../db/useKonto';
import { accountOf } from '../lib/fixkostenkonto';
import { t } from '../lib/kontoTexts';
import {
  ALL_MONTHS,
  currentPlan,
  defaultDueMonths,
  monthlyEquivalentOfPlan,
  samePlan,
  sortedCategories,
} from '../lib/calc';
import { amountToInput, formatAvg, parseAmount } from '../lib/format';
import { monthOf, periodLabel, shortMonthName } from '../lib/period';
import type { Account, Dataset, Frequency, Period, Position } from '../lib/types';
import { BottomSheet } from './BottomSheet';
import { FREQUENCY_LABEL } from './Chips';
import {
  AmountField,
  DateField,
  MonthChips,
  monthOptions,
  PrimaryButton,
  Segmented,
  SelectField,
  SwitchField,
  TextField,
} from './form';

interface Props {
  ds: Dataset;
  today: Period;
  /** edit an existing position; omitted = create */
  position?: Position;
  onClose: () => void;
  onSaved: (positionId: string) => void;
  returnFocusTo?: HTMLElement | null;
  /** create a one-time payment straight from the month view (frequency fixed, date preset) */
  once?: { dueDate: string; period: Period };
}

const RECURRING: Frequency[] = ['monthly', 'quarterly', 'semiannual', 'annual'];

/** Create or edit a position. Plan changes on existing positions ask "Ab wann gilt das?". */
export function PositionFormSheet({ ds, today, position, onClose, onSaved, returnFocusTo, once: onceOnly }: Props) {
  const categories = sortedCategories(ds);
  const plan = position ? currentPlan(position, today) : null;

  const [name, setName] = useState(position?.name ?? '');
  const [categoryId, setCategoryId] = useState(position?.categoryId ?? categories.find((c) => c.kind === 'expense')?.id ?? categories[0]?.id ?? '');
  const [amountText, setAmountText] = useState(plan ? amountToInput(plan.amount) : '');
  const [frequency, setFrequency] = useState<Frequency>(plan?.frequency ?? (onceOnly ? 'once' : 'monthly'));
  const [dueMonths, setDueMonths] = useState<number[]>(
    plan && plan.frequency !== 'monthly' ? plan.dueMonths : defaultDueMonths('quarterly', monthOf(today)),
  );
  const [startMonth, setStartMonth] = useState<number>(plan && plan.frequency !== 'monthly' ? plan.dueMonths[0]! : monthOf(today));
  const [dueDayText, setDueDayText] = useState(plan?.dueDay && plan.frequency !== 'once' ? String(plan.dueDay) : '');
  const [dueDate, setDueDate] = useState(plan?.dueDate ?? onceOnly?.dueDate ?? '');
  const [note, setNote] = useState(position?.note ?? '');
  const [fromNet, setFromNet] = useState(position?.fromNet !== false);
  const [toCushion, setToCushion] = useState(position?.toCushion === true);
  const [validFrom, setValidFrom] = useState<Period>(today);
  const [changeMode, setChangeMode] = useState<'from' | 'correct'>('from');
  const [fromPeriod, setFromPeriod] = useState<Period>(today);
  // inline errors appear once a field was edited; the save button stays disabled until valid
  const [dirty, setDirty] = useState({ name: false, amount: false, dueDate: false });
  const [saving, setSaving] = useState(false);
  // Rücklage / Direkt: only while „Fixkosten einplanen“ is on; until touched it follows the category
  const { settings } = useKonto();
  const konto = settings.enabled;
  // „Nicht einplanen“: stored as account 'spielgeld' (spielgeld-planer); counts in no sum
  const [unplanned, setUnplanned] = useState(position?.account === 'spielgeld');
  const [accountChoice, setAccountChoice] = useState<Account | null>(position?.account && position.account !== 'spielgeld' ? position.account : null);
  const categoryKind = categories.find((c) => c.id === categoryId)?.kind;
  const account: Account =
    accountChoice ?? (position && !position.account ? accountOf(ds, position) : position?.account === 'spielgeld' ? 'girokonto' : defaultAccount(categoryKind));
  /** what is stored: „Nicht einplanen“ → 'spielgeld', else Rücklage / Direkt (without the mode: the default by kind) */
  const storedAccount: Account = unplanned ? 'spielgeld' : konto ? account : position?.account === 'spielgeld' ? 'girokonto' : defaultAccount(categoryKind);

  const once = frequency === 'once';
  // „Von ‚Frei verfügbar‘ abziehen“: only one-time payments in a Vermögensaufbau category
  const savingsCategory = categories.find((c) => c.id === categoryId)?.kind === 'savings';
  const showFromNet = once && savingsCategory;
  // „Geht in den Polster“ (polster-haken-rueckgaengig): only Vermögensaufbau, only with a Polster set up
  const showToCushion = savingsCategory && settings.cushionBalance !== null;
  // money that does not come from the net salary never goes through the Rücklage; „nicht eingeplant“ neither
  const showAccount = konto && !unplanned && !(showFromNet && !fromNet);
  // what calc does with it: a one-time payment counts in the month of its due date, into
  // Vermögensaufbau (savings category) or into that month's Fixkosten (expense category)
  const dueMonth = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate.slice(0, 7) : onceOnly?.period;
  const onceSubtitle = dueMonth
    ? `für ${periodLabel(dueMonth)}, ${savingsCategory ? 'zählt zum Vermögensaufbau' : 'zählt zu den Fixkosten dieses Monats'}`
    : undefined;
  // an existing position keeps its kind: recurring ones never turn into a one-time payment and vice versa
  // the Positionen tab is for fixed costs; one-time payments are created in their month
  const frequencies: Frequency[] = onceOnly || plan?.frequency === 'once' ? [] : RECURRING;
  const amount = parseAmount(amountText);
  const dueDay = dueDayText.trim() === '' ? undefined : Number(dueDayText);
  const errors = {
    name: name.trim() === '' ? 'Bitte einen Namen eingeben.' : null,
    amount:
      amountText.trim() === ''
        ? 'Bitte einen Betrag eingeben.'
        : amount === null
          ? 'Bitte einen Betrag eingeben, z. B. 12,50'
          : amount <= 0
            ? 'Der Betrag muss größer als 0 sein.'
            : null,
    months: !once && frequency !== 'monthly' && dueMonths.length === 0 ? 'Mindestens einen Monat wählen.' : null,
    dueDay:
      !once && dueDay !== undefined && (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) ? 'Tag zwischen 1 und 31.' : null,
    dueDate: once && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? 'Bitte das Fälligkeitsdatum wählen.' : null,
  };
  const valid = !Object.values(errors).some(Boolean) && categoryId !== '';

  const nextPlan: PlanInput | null =
    amount !== null && amount > 0
      ? once
        ? { amount, frequency, dueMonths: [Number(dueDate.slice(5, 7))], dueDay: Number(dueDate.slice(8, 10)), dueDate }
        : { amount, frequency, dueMonths: frequency === 'monthly' ? ALL_MONTHS : dueMonths, ...(dueDay ? { dueDay } : {}) }
      : null;
  const planChanged = !!(position && plan && nextPlan && !samePlan(nextPlan, plan));
  const equivalent = useMemo(() => (nextPlan ? monthlyEquivalentOfPlan({ validFrom: today, ...nextPlan }) : null), [nextPlan, today]);

  function chooseFrequency(f: Frequency) {
    setFrequency(f);
    if (f !== 'monthly' && f !== 'once') setDueMonths(defaultDueMonths(f, startMonth));
  }

  function chooseStart(m: number) {
    setStartMonth(m);
    if (frequency !== 'monthly' && frequency !== 'once') setDueMonths(defaultDueMonths(frequency, m));
  }

  async function save() {
    if (!valid || !nextPlan || saving) return;
    setSaving(true);
    try {
      if (!position) {
        const id = await createPosition(
          db,
          { name, categoryId, note, plan: nextPlan, fromNet: showFromNet || unplanned ? fromNet : undefined, account: storedAccount, toCushion: savingsCategory && toCushion },
          validFrom,
        );
        onSaved(id);
        return;
      }
      await updatePositionInfo(db, position.id, { name, categoryId, note, fromNet: showFromNet || unplanned ? fromNet : undefined, toCushion: savingsCategory && toCushion });
      // „Nicht einplanen“ on → 'spielgeld'; switched off → 'girokonto' (or Rücklage / Direkt as chosen)
      const wasUnplanned = position.account === 'spielgeld';
      if (unplanned !== wasUnplanned || (konto && !unplanned && accountChoice && accountChoice !== accountOf(ds, position))) {
        await setPositionAccount(db, position.id, storedAccount);
      }
      if (planChanged) {
        await changePlan(
          db,
          position.id,
          nextPlan,
          once ? { type: 'once' } : changeMode === 'from' ? { type: 'from', validFrom: fromPeriod } : { type: 'correct' },
          today,
        );
      }
      onSaved(position.id);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      title={
        position ? (plan?.frequency === 'once' ? 'Einmalige Zahlung bearbeiten' : 'Position bearbeiten') : onceOnly ? 'Einmalige Zahlung' : 'Neue Position'
      }
      subtitle={
        position
          ? position.name
          : onceOnly
            ? onceSubtitle
            : 'Fixkosten oder Sparplan'
      }
      onClose={onClose}
      returnFocusTo={returnFocusTo}
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        data-testid="position-form"
      >
        <TextField
          label="Name"
          value={name}
          onChange={(v) => {
            setName(v);
            setDirty((d) => ({ ...d, name: true }));
          }}
          placeholder={onceOnly ? 'z. B. Hotel, Reparatur' : 'z. B. Versicherung'}
          error={dirty.name ? errors.name : null}
        />
        <SelectField
          label="Kategorie"
          value={categoryId}
          onChange={setCategoryId}
          options={categories.map((c) => ({ value: c.id, label: c.kind === 'savings' ? `${c.name} (Vermögensaufbau)` : c.name }))}
        />
        <AmountField
          label="Betrag"
          value={amountText}
          onChange={(v) => {
            setAmountText(v);
            setDirty((d) => ({ ...d, amount: true }));
          }}
          error={dirty.amount ? errors.amount : null}
          hint={
            equivalent !== null && frequency !== 'monthly' && !once ? (
              <>
                Ø <span className="num">{formatAvg(equivalent)}</span> pro Monat
              </>
            ) : undefined
          }
        />
        {showAccount && (
          <div data-testid="account-field">
            <Segmented<Account>
              label={t('account.question')}
              value={account}
              onChange={setAccountChoice}
              options={[
                { value: 'fixkostenkonto', label: t('account.reserve') },
                { value: 'girokonto', label: t('account.salary') },
              ]}
              info={t('account.info')}
            />
          </div>
        )}
        {showToCushion && (
          <SwitchField label={t('cushion.tick.switch')} checked={toCushion} onChange={setToCushion} info={t('cushion.tick.switch.info')} testId="to-cushion" />
        )}
        <SwitchField
          label={t('unplanned.label')}
          checked={unplanned}
          onChange={(v) => {
            setUnplanned(v);
            if (!v) setAccountChoice('girokonto');
          }}
          info={t('unplanned.info')}
          testId="unplanned-field"
        />
        {/* monat-ist-monat: „nicht eingeplant“ from the salary counts against the Spielgeld (④), from another source not */}
        {unplanned && !showFromNet && (
          <div data-testid="source-field">
            <Segmented<'salary' | 'other'>
              label={t('source.label')}
              value={fromNet ? 'salary' : 'other'}
              onChange={(v) => setFromNet(v === 'salary')}
              options={[
                { value: 'salary', label: t('source.salary') },
                { value: 'other', label: t('source.other') },
              ]}
              info={t('source.info')}
            />
          </div>
        )}
        {frequencies.length > 0 ? (
          <Segmented
            label="Häufigkeit"
            value={frequency}
            onChange={chooseFrequency}
            options={frequencies.map((f) => ({ value: f, label: FREQUENCY_LABEL[f] }))}
            gridClass={frequencies.length > 4 ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'}
          />
        ) : (
          !onceOnly && <p className="text-[14px] text-ink-mute">Häufigkeit: Einmalig</p>
        )}
        {once && (
          <>
            <DateField
              label="Fällig am"
              value={dueDate}
              onChange={(v) => {
                setDueDate(v);
                setDirty((d) => ({ ...d, dueDate: true }));
              }}
              error={dirty.dueDate ? errors.dueDate : null}
              hint={dueDate ? 'erscheint nur in diesem Monat' : 'Pflichtfeld – die Zahlung erscheint nur im Monat der Fälligkeit'}
              testId="due-date"
            />
            {showFromNet && (
              <SwitchField
                label="Von ‚Frei verfügbar‘ abziehen"
                checked={fromNet}
                onChange={setFromNet}
                info="Aus, wenn das Geld nicht aus deinem Gehalt kommt. Zum Beispiel eine Mieteinnahme. Es zählt dann zum Vermögensaufbau, aber nicht gegen ‚Frei verfügbar‘."
                testId="from-net"
              />
            )}
            {!position && (
              <p className="rounded-2xl bg-zinc-50 px-3 py-2.5 text-[13px] leading-snug text-ink-soft" data-testid="once-hint">
                Gehört die Zahlung zu einer bestehenden Position (z. B. Strom-Nachzahlung)? Dann dort ‚Einmalbetrag hinzufügen‘.
              </p>
            )}
          </>
        )}
        {frequency !== 'monthly' && !once && (
          <>
            <SelectField
              label="Startmonat"
              value={String(startMonth)}
              onChange={(v) => chooseStart(Number(v))}
              options={ALL_MONTHS.map((m) => ({ value: String(m), label: shortMonthName(m) }))}
              info="Setzt die Fälligkeitsmonate automatisch – darunter einzeln anpassbar."
            />
            <MonthChips label="Fällig in" value={dueMonths} onChange={setDueMonths} error={errors.months} />
          </>
        )}
        {!once && (
        <TextField
          label="Fälligkeitstag"
          optional
          inputMode="numeric"
          value={dueDayText}
          onChange={(v) => setDueDayText(v.replace(/[^0-9]/g, '').slice(0, 2))}
          placeholder="1–31"
          error={errors.dueDay}
          info="31 = letzter Tag des Monats"
        />
        )}
        <TextField label="Notiz" optional multiline value={note} onChange={setNote} placeholder="z. B. Vertrag bis 2027" />

        {!position && !once && (
          <SelectField label="Gilt ab" value={validFrom} onChange={setValidFrom} options={monthOptions(today)} />
        )}

        {planChanged && !once && (
          <fieldset className="rounded-2xl border border-accent-ink/40 bg-accent-soft/60 p-3" data-testid="change-mode">
            <legend className="px-1 text-[14px] font-semibold text-ink">Betrag oder Zahlungsplan geändert</legend>
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl p-2">
              <input
                type="radio"
                name="change-mode"
                checked={changeMode === 'from'}
                onChange={() => setChangeMode('from')}
                className="mt-1 h-5 w-5 accent-accent"
              />
              <span className="flex-1">
                <span className="block text-[15px] font-medium text-ink">Ab wann gilt das?</span>
                <span className="block text-[13px] text-ink-mute">Frühere Monate bleiben unverändert. Zählt als Optimierung bzw. Erhöhung.</span>
              </span>
            </label>
            {changeMode === 'from' && (
              <div className="px-2 pb-2">
                <SelectField label="Gilt ab" value={fromPeriod} onChange={setFromPeriod} options={monthOptions(today)} />
              </div>
            )}
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl p-2">
              <input
                type="radio"
                name="change-mode"
                checked={changeMode === 'correct'}
                onChange={() => setChangeMode('correct')}
                className="mt-1 h-5 w-5 accent-accent"
              />
              <span className="flex-1">
                <span className="block text-[15px] font-medium text-ink">Tippfehler korrigieren</span>
                <span className="block text-[13px] text-ink-mute">
                  Überschreibt den Plan seit {periodLabel(plan!.validFrom)}. Keine Optimierung, abgehakte Monate bleiben.
                </span>
              </span>
            </label>
          </fieldset>
        )}

        <div className="pt-1">
          <PrimaryButton disabled={!valid || saving}>
            {position ? 'Speichern' : onceOnly ? 'Zahlung anlegen' : 'Position anlegen'}
          </PrimaryButton>
        </div>
      </form>
    </BottomSheet>
  );
}
