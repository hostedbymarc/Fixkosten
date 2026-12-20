import { localToday } from './activeMonth';
import { formatEUR } from './format';
import { t } from './kontoTexts';
import type { CushionCover } from './polster';

/** „5,7“: months with one decimal (as before in „Damit zahlst du“) */
export const monthsText = (n: number) => n.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * aufraeumen-3, Board 21: the top line of the green card – left „€ {fehlt} bis zum Ziel“ (reached: „Ziel erreicht“),
 * right „Ziel € {Ziel}“. Without a goal: left „Geschafft“ as before, nothing right. Cents.
 */
export function polsterHead(balance: number, goal: number | null): { left: string; right: string | null; reached: boolean } {
  if (goal === null) return { left: t('cushion.done'), right: null, reached: false };
  const reached = balance >= goal;
  return {
    left: reached ? t('cushion4.reached') : t('cushion4.toGoal', { betrag: formatEUR((goal - balance) / 100) }),
    right: t('cushion.goal', { betrag: formatEUR(goal / 100) }),
    reached,
  };
}

/** „Reicht für {n} Monate Fixkosten.“ – null without months (no fixed costs). */
export function polsterSentence(cover: CushionCover): string | null {
  return cover.months === null ? null : t('cushion4.reaches', { n: monthsText(cover.months) });
}

/**
 * The ⓘ next to the sentence – the other numbers of the former card „Damit zahlst du“:
 * „Mit Spielgeld: {m} Monate. Am Ziel: {n2} Monate, mit Spielgeld {m2}.“ Without a goal only the first sentence.
 */
export function polsterInfo(cover: CushionCover): string | null {
  if (cover.months === null || cover.monthsWithSpielgeld === null) return null;
  const parts = [t('cushion4.info.spielgeld', { m: monthsText(cover.monthsWithSpielgeld) })];
  if (cover.atGoal !== null && cover.atGoalWithSpielgeld !== null) {
    parts.push(t('cushion4.info.goal', { n2: monthsText(cover.atGoal), m2: monthsText(cover.atGoalWithSpielgeld) }));
  }
  return parts.join(' ');
}

/** The rule of „Ziel und Regel“ in plain words. */
export function ruleText(rule: 'all' | 'share', share: number): string {
  return rule === 'share' ? t('cushion4.rule.share', { prozent: share }) : t('cushion4.rule.all');
}

/** A date of the Verlauf: „19.12.“ in the running year, else „19.12.2025“. `iso` 'YYYY-MM-DD'. */
export function historyDate(iso: string, today: Date = localToday()): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return y === today.getFullYear() ? `${d}.${m}.` : `${d}.${m}.${y}`;
}
