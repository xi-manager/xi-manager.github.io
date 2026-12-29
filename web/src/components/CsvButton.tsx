import { csvFileName, type CsvKind, type HistoryCsvLabels, type SquadCsvLabels, type TransfersCsvLabels } from '../domain/csv';
import { downloadCsv } from '../domain/download';
import { useI18n } from '../i18n';
import { Icon, useToast } from './ui';

/** "Export CSV": builds the text in memory and downloads it with the dated file name. Nothing leaves the device. */
export function CsvButton({ kind, label, disabled, build }: { kind: CsvKind; label: string; disabled?: boolean; build: () => string }) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <button
      type="button"
      className="btn"
      disabled={disabled}
      onClick={() => {
        const name = csvFileName(kind);
        const ok = downloadCsv(name, build());
        if (ok) toast.show(t('y_csvSaved', { name }));
        else toast.show(t('y_csvFailed'), 'bad');
      }}
    >
      <Icon name="download" className="tab-icon" /> {label}
    </button>
  );
}

/** Header and word tables of the three CSV files, in the language of the screen. */
export function useCsvLabels(): { squad: SquadCsvLabels; transfers: TransfersCsvLabels; history: HistoryCsvLabels } {
  const { t, lang } = useI18n();
  const pos = { 1: t('slotGK'), 2: t('slotD'), 3: t('slotMF'), 4: t('slotF') };
  return {
    squad: {
      header: [t('y_csvName'), t('y_csvPos'), t('y_csvSlot'), t('y_csvAge'), t('y_csvSkill'), t('y_csvForm'), t('y_csvShirt'), t('y_csvSpecial'), t('y_csvStatus')],
      pos,
      slot: { ...pos, 5: t('slotR'), 10: t('slotO') },
      lang,
    },
    transfers: { header: [t('y_csvDir'), t('y_csvDate'), t('y_csvName'), t('y_csvAge'), t('y_csvSkill'), t('y_csvPos'), t('y_csvPrice'), t('y_csvType')], dir: { in: t('y_csvIn'), out: t('y_csvOut') }, pos, lang },
    history: { header: [t('y_csvAt'), t('y_csvDay'), t('y_csvFunds'), t('y_csvBids'), t('y_csvPlayers'), t('y_csvAvgSkill'), t('y_csvAvgForm'), t('y_csvXiSkill')], lang },
  };
}
