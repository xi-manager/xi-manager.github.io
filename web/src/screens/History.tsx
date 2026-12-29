// Transferências > Histórico (transferHistory) and the read-only direct bids / offers (GET bids). Lazy-loaded by the routes.
import { useMemo, useState } from "react";
import { api } from "../api";
import { BarChart } from "../components/charts";
import { CsvButton, useCsvLabels } from "../components/CsvButton";
import { transfersCsv } from "../domain/csv";
import { PlayerCard } from "../components/PlayerCard";
import {
  EmptyState,
  ErrorState,
  Notice,
  Segmented,
  Skeleton,
} from "../components/ui";
import { fmtDate, fmtNumber } from "../domain/format";
import {
  byMonth,
  pageSlice,
  parseDirect,
  parseHistory,
  summarise,
  type Deal,
  type DirectItem,
} from "../domain/history";
import { useI18n } from "../i18n";
import { useAsync } from "../state/hooks";
import { useSession } from "../state/session";

type Tab = "in" | "out" | "direct";
const PAGE = 30;
/** The monthly charts draw only the newest months (a 300-unit-wide phone chart cannot hold 40-100 readable bars); "Ver tabela" lists all of them. */
const CHART_MONTHS = 12;

function DealRow({ d }: { d: Deal }) {
  const { t, lang } = useI18n();
  return (
    <PlayerCard
      variant="row"
      compactStats
      player={{
        playerId: d.playerId,
        name: d.name,
        age: d.age,
        skill: d.skill,
        prefPlayPosition: d.prefPlayPosition,
        specialSkills: d.specialSkills,
      }}
      faceKey={`${d.direction}-${d.playerId}-${d.date}`}
      extra={
        <span className="muted">
          {d.date ? fmtDate(d.date, lang) : "?"} ·{" "}
          {t("histTypeN", { n: d.transferType })}
        </span>
      }
      end={
        d.price > 0 ? (
          <b>{fmtNumber(d.price, lang)}</b>
        ) : (
          <span className="chip">{t("histFreeTag")}</span>
        )
      }
    />
  );
}

function DirectList({ title, items }: { title: string; items: DirectItem[] }) {
  const { t, lang } = useI18n();
  return (
    <section className="stack" aria-label={title}>
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="muted">{t("directEmpty")}</p>
      ) : (
        <ul className="plainlist">
          {items.map((d, i) => (
            <li key={`${d.id}-${i}`} className="row between">
              <span>
                <b>{d.name}</b>{" "}
                <span className="muted">
                  {[
                    d.position,
                    d.age !== undefined ? t("ageYears", { n: d.age }) : null,
                    d.skill !== undefined ? `${t("skill")} ${d.skill}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <b>{d.amount !== undefined ? fmtNumber(d.amount, lang) : "–"}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Transferências > Histórico. */
export function History() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const csv = useCsvLabels();
  const [tab, setTab] = useState<Tab>("in");
  const [page, setPage] = useState({ in: 1, out: 1 });
  const q = useAsync<{ history: unknown; bids: unknown }>(async () => {
    const [history, bids] = await Promise.all([
      api.transferHistory(),
      api.bids().catch(() => null),
    ]);
    return { history, bids };
  }, [session.activeTeamId]);
  const data = useMemo(() => parseHistory(q.data?.history), [q.data]);
  const direct = useMemo(() => parseDirect(q.data?.bids), [q.data]);
  const sum = useMemo(() => (data ? summarise(data) : null), [data]);
  const months = useMemo(() => (data ? byMonth(data) : []), [data]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!data || !sum)
    return <Notice>{t("dataNotShown", { what: t("tabHistory") })}</Notice>;
  const empty = data.bought.length === 0 && data.gone.length === 0;
  const list = tab === "in" ? data.bought : tab === "out" ? data.gone : [];
  const shown = tab === "direct" ? [] : pageSlice(list, page[tab], PAGE);
  const left = list.length - shown.length;
  const hasMoney = sum.spent > 0 || sum.earned > 0;

  return (
    <>
      {!empty && (
        <div className="row">
          <CsvButton
            kind="transfers"
            label={t("y_csvTransfers")}
            build={() =>
              transfersCsv([...data.bought, ...data.gone], csv.transfers)
            }
          />
        </div>
      )}
      {!empty && (
        <section className="card" aria-labelledby="hs-h">
          <h2 id="hs-h">{t("histSummary")}</h2>
          <div className="statgrid">
            <div className="statbox">
              <span className="muted">{t("histSpent")}</span>
              <b className="num" data-testid="hist-spent">
                {fmtNumber(sum.spent, lang)}
              </b>
              <span className="muted">
                {t("histPaid", { n: sum.paidIn })} ·{" "}
                {t("histFree", { n: sum.freeIn })}
              </span>
            </div>
            <div className="statbox">
              <span className="muted">{t("histEarned")}</span>
              <b className="num" data-testid="hist-earned">
                {fmtNumber(sum.earned, lang)}
              </b>
              <span className="muted">
                {t("histPaid", { n: sum.paidOut })} ·{" "}
                {t("histFree", { n: sum.freeOut })}
              </span>
            </div>
          </div>
          {!hasMoney && <p className="muted">{t("histNoMoney")}</p>}
          {sum.bestSale && (
            <div className="stack" data-testid="hist-best-sale">
              <h3>{t("histBestSale")}</h3>
              <DealRow d={sum.bestSale} />
            </div>
          )}
          {sum.bestBuy && (
            <div className="stack" data-testid="hist-best-buy">
              <h3>{t("histBestBuy")}</h3>
              <DealRow d={sum.bestBuy} />
            </div>
          )}
          {months.length > 0 && (
            <BarChart
              title={t("histChartMonth")}
              desc={t("histChartMonthDesc")}
              orientation="vertical"
              series={[t("histMonthIn"), t("histMonthOut")]}
              items={months.map((m) => ({
                label: m.month.slice(2),
                values: [m.inCount, m.outCount],
              }))}
              maxBars={CHART_MONTHS}
              note={t("hs_last12")}
            />
          )}
          {hasMoney && months.length > 0 && (
            <BarChart
              title={t("histChartMoney")}
              desc={t("histChartMoneyDesc")}
              orientation="vertical"
              series={[t("histSpent"), t("histEarned")]}
              items={months.map((m) => ({
                label: m.month.slice(2),
                values: [m.spent, m.earned],
              }))}
              maxBars={CHART_MONTHS}
              note={t("hs_last12")}
            />
          )}
          <p className="muted">{t("histNoClub")}</p>
        </section>
      )}

      <section className="card" aria-labelledby="hl-h">
        <h2 id="hl-h">{t("histTitle")}</h2>
        <Segmented<Tab>
          legend={t("histTitle")}
          hideLegend
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "in",
              label: `${t("histBought")} (${data.bought.length})`,
            },
            { value: "out", label: `${t("histGone")} (${data.gone.length})` },
            { value: "direct", label: t("histDirect") },
          ]}
        />
        {tab === "direct" ? (
          <>
            <DirectList title={t("directBids")} items={direct.bids} />
            <DirectList title={t("directOffers")} items={direct.offers} />
            <p className="muted">{t("directNote")}</p>
          </>
        ) : empty || list.length === 0 ? (
          <EmptyState title={t("histEmpty")} help={t("histEmptyHelp")} />
        ) : (
          <>
            <div
              className="stack"
              role="list"
              aria-label={tab === "in" ? t("histBought") : t("histGone")}
            >
              {shown.map((d, i) => (
                <div role="listitem" key={`${d.playerId}-${d.date}-${i}`}>
                  <DealRow d={d} />
                </div>
              ))}
            </div>
            {left > 0 && (
              <button
                type="button"
                className="btn block"
                onClick={() => setPage({ ...page, [tab]: page[tab] + 1 })}
              >
                {t("histMore", { n: left })}
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}
