import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ResponsiveContainer,
    ComposedChart,
    AreaChart,
    Area,
    Line,
    BarChart,
    Bar,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ReferenceLine,
    ReferenceArea
} from 'recharts';
import {
    ShieldCheck,
    RefreshCw,
    TrendingUp,
    TrendingDown,
    ExternalLink,
    AlertCircle,
    Info,
    Layers,
    CalendarClock,
    Database
} from 'lucide-react';
import { API_URL } from '../../utils/apiConfig';
import { getOrFetchCached, invalidateCachedValue } from '../../utils/clientCache';

interface PricePoint {
    date: string;
    close: number;
}

interface MonthlyFlowPoint {
    period: string;
    netFlowUsdM: number | null;
    ytdCumulativeFlowUsdM: number | null;
    tradingDays: number;
    monthlyPrice: number | null;
}

interface Quarterly13fPoint {
    period: string;
    dateLabel: string;
    minHoldings: number | null;
    reportedHoldings: number;
    maxHoldings: number | null;
    isQ4Scenario: boolean;
    event: string;
}

interface AdjustmentItem {
    metricLayer: 'A' | 'B';
    category: string;
    label: string;
    deltaCoins: number;
    asOf: string;
    sourcePriority: string;
    sourceName: string;
    sourceUrl: string;
    note: string;
}

interface CryptoInstitutionalAsset {
    id: 'btc' | 'eth' | 'zec' | 'ltc';
    symbol: string;
    yahooSymbol: string;
    name: string;
    color: string;
    circulatingSupply: number;
    asOf: string;
    etfStatus: string;
    summary: string;
    etfFundTotal: {
        totalCoins: number;
        valuationUsd: number | null;
        supplySharePct: number;
        sourceLabel: string;
        sourceUrl: string;
        note: string;
    };
    institutionalBreakdown: {
        corporateSelfCustodyCoins: number;
        etf13fSharePct: number;
        etf13fIndirectCoins: number;
        otherDisclosedFundCoins: number;
    };
    estimate: {
        minHoldings: number;
        reportedHoldings: number;
        maxHoldings: number;
        minNote: string;
        reportedNote: string;
        maxNote: string;
    };
    monthlyFlowSeries: MonthlyFlowPoint[];
    quarterly13fSeries: Quarterly13fPoint[];
    farsideMeta: {
        available: boolean;
        sourceUrl: string | null;
        lastDate: string | null;
        allTimeTotalUsdM: number | null;
        recentDaily: { date: string; netFlowUsdM: number }[];
        note: string;
        error: string | null;
    };
    adjustments: AdjustmentItem[];
    market: {
        price: number | null;
        change: number;
        changePercent: number;
        dayHigh: number | null;
        dayLow: number | null;
        marketCap: number | null;
        volume24h: number | null;
        priceHistory: PricePoint[];
        error: string | null;
    };
    valuationUsd: {
        min: number | null;
        reported: number | null;
        max: number | null;
    };
    supplySharePct: {
        min: number;
        reported: number;
        max: number;
    };
}

interface CryptoInstitutionalResponse {
    fetchedAt: string;
    dataAsOf: string;
    next13fDeadline?: string;
    methodology: string;
    assets: CryptoInstitutionalAsset[];
}

const CACHE_KEY = 'investments:crypto-institutional:v5';
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAN_CITY_SKY = '#6CABDD';

const formatPrice = (value: number | null | undefined): string => {
    if (value == null || Number.isNaN(value)) return '—';
    const maxFrac = value >= 1000 ? 2 : value >= 10 ? 2 : 4;
    return `$${value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: maxFrac
    })}`;
};

const formatAxisPrice = (value: number): string => {
    if (value == null || Number.isNaN(value)) return '';
    if (value >= 10_000) return `$${(value / 1_000).toFixed(0)}K`;
    if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
    if (value >= 100) return `$${Math.round(value)}`;
    return `$${value.toFixed(0)}`;
};

const formatFlowUsdM = (valueM: number | null | undefined, withSign = true): string => {
    if (valueM == null || Number.isNaN(valueM)) return '—';
    const abs = Math.abs(valueM);
    const sign = valueM > 0 ? (withSign ? '+' : '') : valueM < 0 ? '-' : '';
    if (abs >= 1000) {
        return `${sign}$${(abs / 1000).toFixed(2)}B`;
    }
    if (abs >= 100) {
        return `${sign}$${Math.round(abs)}M`;
    }
    return `${sign}$${abs.toFixed(1)}M`;
};

const formatAxisFlowM = (valueM: number): string => {
    if (valueM === 0) return '$0';
    const abs = Math.abs(valueM);
    const sign = valueM > 0 ? '+' : '-';
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}B`;
    return `${sign}$${Math.round(abs)}M`;
};

const formatCompactCoins = (value: number, symbol?: string): string => {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    let formatted: string;
    if (abs >= 1_000_000) {
        formatted = `${(abs / 1_000_000).toFixed(2)}M`;
    } else if (abs >= 1_000) {
        formatted = `${(abs / 1_000).toFixed(1)}K`;
    } else {
        formatted = abs.toLocaleString('en-US');
    }
    return symbol ? `${sign}${formatted} ${symbol}` : `${sign}${formatted}`;
};

const formatSignedCompactCoins = (value: number): string => {
    const abs = Math.abs(value);
    const sign = value > 0 ? '+' : value < 0 ? '-' : '';
    if (abs >= 1_000_000) {
        return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
        return `${sign}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
    }
    return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
};

const formatCompactUsd = (value: number | null | undefined): string => {
    if (value == null || Number.isNaN(value)) return '—';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) {
        return `$${(value / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
        return `$${(value / 1_000_000).toFixed(1)}M`;
    }
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
};

const formatFullCoins = (value: number, withSign = false): string => {
    const prefix = withSign && value > 0 ? '+' : '';
    return `${prefix}${Math.round(value).toLocaleString('en-US')}`;
};

interface AdminCryptoInstitutionalPanelProps {
    standalone?: boolean;
}

export const AdminCryptoInstitutionalPanel: React.FC<AdminCryptoInstitutionalPanelProps> = ({ standalone = false }) => {
    const [data, setData] = useState<CryptoInstitutionalResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedCoinId, setSelectedCoinId] = useState<'btc' | 'eth' | 'zec' | 'ltc'>('btc');
    const [rightPanelTab, setRightPanelTab] = useState<'quarterly13f' | 'compare'>('quarterly13f');
    const [compareMode, setCompareMode] = useState<'supplyPct' | 'usd'>('supplyPct');
    const [isFlowHovered, setIsFlowHovered] = useState<boolean>(false);
    const [isQuarterlyHovered, setIsQuarterlyHovered] = useState<boolean>(false);

    const loadData = useCallback(async (forceRefresh = false) => {
        if (forceRefresh) {
            setRefreshing(true);
            invalidateCachedValue(CACHE_KEY);
        } else {
            setLoading(true);
        }
        setError(null);

        try {
            const result = await getOrFetchCached<CryptoInstitutionalResponse>(
                CACHE_KEY,
                CACHE_TTL_MS,
                async () => {
                    const url = `${API_URL}/api/investments/crypto-institutional${forceRefresh ? '?refresh=1' : ''}`;
                    const res = await fetch(url);
                    if (!res.ok) {
                        throw new Error(`HTTP ${res.status}`);
                    }
                    return res.json();
                }
            );
            setData(result);
        } catch (err: any) {
            console.error('Failed to load crypto institutional data:', err);
            setError('실시간 크립토 시세 및 공식 ETF/기관 보유량 데이터를 불러오지 못했습니다.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadData(false);
    }, [loadData]);

    const selectedAsset = useMemo(() => {
        if (!data?.assets?.length) return null;
        return data.assets.find((a) => a.id === selectedCoinId) || data.assets[0];
    }, [data, selectedCoinId]);

    // Monthly real flow + real price chart domain
    const flowDomain = useMemo(() => {
        if (!selectedAsset?.monthlyFlowSeries?.length) return [-100, 100];
        const vals = selectedAsset.monthlyFlowSeries
            .map((pt) => pt.netFlowUsdM)
            .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
        if (!vals.length) return [-100, 100];
        const min = Math.min(0, ...vals);
        const max = Math.max(0, ...vals);
        const span = max - min || 100;
        return [Math.floor(min - span * 0.22), Math.ceil(max + span * 0.24)];
    }, [selectedAsset]);

    const priceDomain = useMemo(() => {
        if (!selectedAsset?.monthlyFlowSeries?.length) return [0, 100];
        const prices = selectedAsset.monthlyFlowSeries
            .map((pt) => pt.monthlyPrice)
            .filter((p): p is number => typeof p === 'number' && !Number.isNaN(p) && p > 0);
        if (!prices.length) return [0, 100];
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        const span = max - min || max * 0.15 || 1;
        return [Math.max(0, Number((min - span * 0.18).toFixed(2))), Number((max + span * 0.22).toFixed(2))];
    }, [selectedAsset]);

    // Quarterly confirmed 13F + Q4 scenario series (ZERO monthly interpolation)
    const quarterlyChartData = useMemo(() => {
        if (!selectedAsset?.quarterly13fSeries?.length) return [];
        return selectedAsset.quarterly13fSeries.map((pt, idx) => {
            const prev = idx > 0 ? selectedAsset.quarterly13fSeries[idx - 1] : null;
            const qoqDeltaCoins = prev ? pt.reportedHoldings - prev.reportedHoldings : null;
            const qoqDeltaPct =
                prev && prev.reportedHoldings > 0 && qoqDeltaCoins != null
                    ? Number(((qoqDeltaCoins / prev.reportedHoldings) * 100).toFixed(1))
                    : null;
            const hasBand = pt.minHoldings != null && pt.maxHoldings != null;
            return {
                ...pt,
                bandBase: hasBand ? pt.minHoldings : null,
                bandSpread: hasBand ? Math.max(0, (pt.maxHoldings as number) - (pt.minHoldings as number)) : null,
                labelAnchor: pt.maxHoldings != null ? pt.maxHoldings : pt.reportedHoldings,
                qoqDeltaCoins,
                qoqDeltaPct
            };
        });
    }, [selectedAsset]);

    const quarterlyDomain = useMemo(() => {
        if (!quarterlyChartData.length) return [0, 100];
        let min = Infinity;
        let max = -Infinity;
        for (const pt of quarterlyChartData) {
            const vals = [pt.reportedHoldings, pt.minHoldings, pt.maxHoldings].filter(
                (v): v is number => typeof v === 'number' && !Number.isNaN(v)
            );
            for (const v of vals) {
                if (v < min) min = v;
                if (v > max) max = v;
            }
        }
        const span = max - min || max * 0.15 || 1;
        return [Math.max(0, Math.floor(min - span * 0.18)), Math.ceil(max + span * 0.34)];
    }, [quarterlyChartData]);

    // 4-Coin cross comparison: Metric A (ETF/Fund Total) vs Metric B (Institutional Estimate)
    const comparisonChartData = useMemo(() => {
        if (!data?.assets?.length) return [];
        return data.assets.map((asset) => {
            if (compareMode === 'supplyPct') {
                return {
                    symbol: asset.symbol,
                    metricA: asset.etfFundTotal.supplySharePct,
                    metricBMin: asset.supplySharePct.min,
                    metricBBase: asset.supplySharePct.reported,
                    metricBMax: asset.supplySharePct.max
                };
            }
            return {
                symbol: asset.symbol,
                metricA:
                    asset.etfFundTotal.valuationUsd != null
                        ? Number((asset.etfFundTotal.valuationUsd / 1_000_000_000).toFixed(2))
                        : 0,
                metricBMin:
                    asset.valuationUsd.min != null
                        ? Number((asset.valuationUsd.min / 1_000_000_000).toFixed(2))
                        : 0,
                metricBBase:
                    asset.valuationUsd.reported != null
                        ? Number((asset.valuationUsd.reported / 1_000_000_000).toFixed(2))
                        : 0,
                metricBMax:
                    asset.valuationUsd.max != null
                        ? Number((asset.valuationUsd.max / 1_000_000_000).toFixed(2))
                        : 0
            };
        });
    }, [data, compareMode]);

    const hasAnyRealMonthlyFlow = useMemo(() => {
        return Boolean(selectedAsset?.monthlyFlowSeries?.some((pt) => pt.netFlowUsdM != null));
    }, [selectedAsset]);

    return (
        <div
            className={`${standalone ? 'mt-2' : 'mt-8'} rounded-2xl border border-[#6CABDD]/40 bg-gradient-to-br from-slate-900 via-[#13223D] to-slate-900 text-white p-6 md:p-8 shadow-lg`}
        >
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#6CABDD]/20 border border-[#6CABDD]/40 text-[#9FD0F5] text-xs font-bold mb-2">
                        <ShieldCheck size={14} />
                        <span>ADMIN ONLY · INSTITUTIONAL CRYPTO TRACKER (ZERO INTERPOLATION)</span>
                    </div>
                    <h4 className="text-xl font-bold text-white">
                        기관투자자 크립토 수급 &amp; 보유량 분석 (BTC · ETH · ZEC · LTC)
                    </h4>
                    <p className="text-sm text-slate-300 mt-1">
                        <span className="text-[#9FD0F5] font-semibold">지표 A (ETF·펀드 전체 잔고)</span>와{' '}
                        <span className="text-amber-300 font-semibold">지표 B (기관 운용 추정량 = 기업 자기자산 + ETF × 13F 기관 비율)</span>를
                        엄격히 분리하고, 월별 차트에는 실시간 Farside 실데이터와 Yahoo Finance 월별 가격만 표시합니다.
                    </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    {data?.fetchedAt && (
                        <div className="text-right">
                            <div className="text-[11px] text-slate-400">공시 기준일: {data.dataAsOf}</div>
                            <div className="text-[11px] text-slate-400">실시간 갱신: {data.fetchedAt}</div>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={() => loadData(true)}
                        disabled={refreshing}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                    >
                        <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                        <span>새로고침</span>
                    </button>
                </div>
            </div>

            {error && (
                <div className="mt-5 rounded-xl bg-rose-500/15 border border-rose-400/30 p-4 flex items-center gap-3 text-sm text-rose-200">
                    <AlertCircle size={18} className="shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {loading && !data ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                    Farside 실시간 ETF 흐름과 Yahoo Finance 시세를 불러오는 중입니다...
                </div>
            ) : data && selectedAsset ? (
                <div className="mt-6 space-y-6">
                    {/* 1. Live Spot Price Cards (4 Coins) */}
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                4대 코인 실시간 시세 (카드 클릭으로 상세 분석 전환)
                            </span>
                            <span className="text-xs text-slate-400">Yahoo Finance + Farside Live Feed</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {data.assets.map((asset) => {
                                const isSelected = asset.id === selectedAsset.id;
                                const isUp = (asset.market.changePercent ?? 0) >= 0;
                                const sparkGradId = `crypto-spark-${asset.id}`;
                                return (
                                    <button
                                        key={asset.id}
                                        type="button"
                                        onClick={() => setSelectedCoinId(asset.id)}
                                        className={`text-left rounded-xl p-4 border transition-all ${
                                            isSelected
                                                ? 'bg-white/12 border-[#6CABDD] ring-1 ring-[#6CABDD]/60 shadow-md'
                                                : 'bg-white/5 border-white/10 hover:bg-white/8 hover:border-white/20'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className="w-2.5 h-2.5 rounded-full"
                                                    style={{ backgroundColor: asset.color }}
                                                />
                                                <span className="font-bold text-sm text-white">{asset.name}</span>
                                                <span className="text-xs font-mono text-slate-400">{asset.symbol}</span>
                                            </div>
                                            <span
                                                className={`inline-flex items-center gap-0.5 text-xs font-semibold px-1.5 py-0.5 rounded ${
                                                    isUp
                                                        ? 'bg-emerald-500/15 text-emerald-300'
                                                        : 'bg-rose-500/15 text-rose-300'
                                                }`}
                                            >
                                                {isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                                                {isUp ? '+' : ''}
                                                {(asset.market.changePercent ?? 0).toFixed(2)}%
                                            </span>
                                        </div>

                                        <div className="mt-2 flex items-baseline justify-between gap-2">
                                            <span className="text-xl font-bold font-mono text-white">
                                                {formatPrice(asset.market.price)}
                                            </span>
                                            {asset.market.dayLow != null && asset.market.dayHigh != null && (
                                                <span className="text-[10px] text-slate-400 font-mono">
                                                    L {formatPrice(asset.market.dayLow)} · H {formatPrice(asset.market.dayHigh)}
                                                </span>
                                            )}
                                        </div>

                                        {/* 14D Mini Sparkline */}
                                        <div className="h-10 mt-2">
                                            {asset.market.priceHistory?.length > 1 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <AreaChart data={asset.market.priceHistory}>
                                                        <defs>
                                                            <linearGradient id={sparkGradId} x1="0" y1="0" x2="0" y2="1">
                                                                <stop offset="0%" stopColor={asset.color} stopOpacity={0.4} />
                                                                <stop offset="100%" stopColor={asset.color} stopOpacity={0.02} />
                                                            </linearGradient>
                                                        </defs>
                                                        <YAxis domain={['dataMin', 'dataMax']} hide />
                                                        <Area
                                                            type="monotone"
                                                            dataKey="close"
                                                            stroke={asset.color}
                                                            strokeWidth={1.75}
                                                            fill={`url(#${sparkGradId})`}
                                                            isAnimationActive={false}
                                                        />
                                                    </AreaChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center text-[11px] text-slate-500">
                                                    시세 히스토리 없음
                                                </div>
                                            )}
                                        </div>

                                        {/* Metric A & Metric B separated */}
                                        <div className="mt-2 pt-2 border-t border-white/10 space-y-1 text-[11px]">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[#9FD0F5]">지표 A · ETF/펀드 전체</span>
                                                <span className="font-mono text-slate-100 font-semibold">
                                                    {formatCompactCoins(asset.etfFundTotal.totalCoins)} ({asset.etfFundTotal.supplySharePct}%)
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between">
                                                <span className="text-amber-300">지표 B · 기관 추정</span>
                                                <span className="font-mono text-slate-200 font-semibold">
                                                    {formatCompactCoins(asset.estimate.minHoldings)} ~ {formatCompactCoins(asset.estimate.maxHoldings)}
                                                </span>
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* 2. Metric A (ETF/Fund Total) vs Metric B (Institutional-Managed 3 Scenarios) Strip */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        {/* Metric A: Total ETF/Fund Holdings (Separate, NO double-counting) */}
                        <div className="lg:col-span-4 rounded-xl bg-[#6CABDD]/10 border border-[#6CABDD]/40 p-4 flex flex-col justify-between">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[#9FD0F5] uppercase tracking-wide">
                                        지표 A · ETF·펀드 전체 보유 코인
                                    </span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/70 border border-[#6CABDD]/30 text-[#9FD0F5]">
                                        기관+개인 합산
                                    </span>
                                </div>
                                <div className="text-2xl font-bold font-mono text-white mt-1.5">
                                    {formatCompactCoins(selectedAsset.etfFundTotal.totalCoins, selectedAsset.symbol)}
                                </div>
                                <div className="text-xs font-mono text-slate-200 mt-0.5">
                                    {formatCompactUsd(selectedAsset.etfFundTotal.valuationUsd)} · 유통량 {selectedAsset.etfFundTotal.supplySharePct}%
                                </div>
                                {selectedAsset.farsideMeta.allTimeTotalUsdM != null && (
                                    <div className="text-[11px] font-mono text-emerald-300 mt-1">
                                        Farside 누적 순유입: {formatFlowUsdM(selectedAsset.farsideMeta.allTimeTotalUsdM)}
                                    </div>
                                )}
                                <p className="text-[11px] text-slate-300 mt-2 leading-snug">
                                    {selectedAsset.etfFundTotal.note}
                                </p>
                            </div>
                            <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">1차 출처 우선</span>
                                <a
                                    href={selectedAsset.etfFundTotal.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#9FD0F5] hover:text-white underline underline-offset-2"
                                >
                                    <span>운용사 공식 페이지</span>
                                    <ExternalLink size={11} />
                                </a>
                            </div>
                        </div>

                        {/* Metric B: Institutional-Managed Estimate (Corporate Self-Custody + ETF * 13F Institutional Share) */}
                        <div className="lg:col-span-8 rounded-xl bg-white/5 border border-white/10 p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                                <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wide">
                                        지표 B · 기관 운용 추정량 (이중 집계 0%)
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-950/70 border border-white/10 text-slate-300 font-mono">
                                        기업 자기자산 {formatCompactCoins(selectedAsset.institutionalBreakdown.corporateSelfCustodyCoins)} + ETF × 13F({selectedAsset.institutionalBreakdown.etf13fSharePct}%) {formatCompactCoins(selectedAsset.institutionalBreakdown.etf13fIndirectCoins)}
                                    </span>
                                </div>
                                <span className="text-[11px] text-slate-400">
                                    Q4 13F 마감: <span className="text-amber-300 font-mono font-semibold">{data.next13fDeadline || '2027-02-16'}</span>
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="rounded-lg bg-slate-950/50 border border-emerald-400/25 p-3">
                                    <div className="text-[11px] text-emerald-300 font-semibold">낮은 시나리오 (Min Floor)</div>
                                    <div className="text-lg font-bold font-mono text-white mt-1">
                                        {formatCompactCoins(selectedAsset.estimate.minHoldings, selectedAsset.symbol)}
                                    </div>
                                    <div className="text-xs font-mono text-slate-300 mt-0.5">
                                        {formatCompactUsd(selectedAsset.valuationUsd.min)} · 유통량 {selectedAsset.supplySharePct.min}%
                                    </div>
                                    <p className="text-[10.5px] text-slate-400 mt-1.5 leading-snug">
                                        {selectedAsset.estimate.minNote}
                                    </p>
                                </div>

                                <div className="rounded-lg bg-slate-950/60 border border-[#6CABDD]/40 p-3">
                                    <div className="text-[11px] text-[#9FD0F5] font-semibold">기준 추정치 (Baseline)</div>
                                    <div className="text-lg font-bold font-mono text-white mt-1">
                                        {formatCompactCoins(selectedAsset.estimate.reportedHoldings, selectedAsset.symbol)}
                                    </div>
                                    <div className="text-xs font-mono text-slate-300 mt-0.5">
                                        {formatCompactUsd(selectedAsset.valuationUsd.reported)} · 유통량 {selectedAsset.supplySharePct.reported}%
                                    </div>
                                    <p className="text-[10.5px] text-slate-400 mt-1.5 leading-snug">
                                        {selectedAsset.estimate.reportedNote}
                                    </p>
                                </div>

                                <div className="rounded-lg bg-slate-950/50 border border-amber-400/25 p-3">
                                    <div className="text-[11px] text-amber-300 font-semibold">높은 시나리오 (Max Upper)</div>
                                    <div className="text-lg font-bold font-mono text-white mt-1">
                                        {formatCompactCoins(selectedAsset.estimate.maxHoldings, selectedAsset.symbol)}
                                    </div>
                                    <div className="text-xs font-mono text-slate-300 mt-0.5">
                                        {formatCompactUsd(selectedAsset.valuationUsd.max)} · 유통량 {selectedAsset.supplySharePct.max}%
                                    </div>
                                    <p className="text-[10.5px] text-slate-400 mt-1.5 leading-snug">
                                        {selectedAsset.estimate.maxNote}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3. Main Charts Row: Left (8 cols) = Monthly Real Farside ETF Flow + Real Price | Right (4 cols) = Quarterly 13F Fan / 4-Coin Compare */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Left Chart: 2026 Monthly Real ETF Net Flow (Farside Live) + Monthly Real Price (Man City Sky Blue) */}
                        <div className="lg:col-span-8 rounded-xl bg-white/5 border border-white/10 p-5">
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-3">
                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span
                                            className="w-3 h-3 rounded-full"
                                            style={{ backgroundColor: selectedAsset.color }}
                                        />
                                        <h5 className="text-base font-bold text-white">
                                            {selectedAsset.name} ({selectedAsset.symbol}) 월별 현물 ETF 실제 순유출입 &amp; 실제 가격
                                        </h5>
                                        {selectedAsset.farsideMeta.available ? (
                                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-semibold">
                                                <Database size={10} />
                                                <span>Farside 실시간 파싱 · ~{selectedAsset.farsideMeta.lastDate || data.dataAsOf}</span>
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-700/60 border border-white/15 text-slate-300 font-semibold">
                                                Farside 일별 피드 미제공 (가격만 표시)
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-400 mt-1">{selectedAsset.farsideMeta.note}</p>
                                </div>
                                <span className="text-[11px] px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300 shrink-0">
                                    좌: ETF 순흐름(US$M) · <span className="text-[#6CABDD] font-semibold">우: Price (USD)</span>
                                </span>
                            </div>

                            {!hasAnyRealMonthlyFlow && (
                                <div className="mb-3 rounded-lg bg-amber-500/10 border border-amber-400/25 px-3.5 py-2 text-xs text-amber-200">
                                    {selectedAsset.symbol}는 Farside 공식 일별 ETF 흐름표가 제공되지 않아 월별 막대를 임의 추정하지 않고 비워두었습니다. 월별 실제 가격 추이와 우측 분기별 공시 보유량(지표 B)을 참고하세요.
                                </div>
                            )}

                            <div className="h-[350px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart
                                        data={selectedAsset.monthlyFlowSeries}
                                        margin={{ top: 28, right: 14, left: 6, bottom: 8 }}
                                        onMouseMove={(state: any) => {
                                            setIsFlowHovered(Boolean(state?.isTooltipActive));
                                        }}
                                        onMouseLeave={() => setIsFlowHovered(false)}
                                    >
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                                        <XAxis
                                            dataKey="period"
                                            interval={0}
                                            padding={{ left: 14, right: 14 }}
                                            tick={{ fill: '#CBD5E1', fontSize: 11 }}
                                            axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            yAxisId="flow"
                                            orientation="left"
                                            domain={flowDomain}
                                            tick={{ fill: '#94A3B8', fontSize: 11 }}
                                            axisLine={false}
                                            tickLine={false}
                                            tickFormatter={formatAxisFlowM}
                                            width={62}
                                        />
                                        <YAxis
                                            yAxisId="price"
                                            orientation="right"
                                            domain={priceDomain}
                                            axisLine={{ stroke: MAN_CITY_SKY, strokeWidth: 1.5 }}
                                            tickLine={{ stroke: MAN_CITY_SKY }}
                                            tick={{ fill: MAN_CITY_SKY, fontSize: 11, fontWeight: 600 }}
                                            tickFormatter={formatAxisPrice}
                                            width={68}
                                            label={{
                                                value: 'Price (USD)',
                                                angle: 90,
                                                position: 'insideRight',
                                                fill: MAN_CITY_SKY,
                                                fontSize: 11,
                                                fontWeight: 700,
                                                offset: 6
                                            }}
                                        />
                                        <ReferenceLine
                                            yAxisId="flow"
                                            y={0}
                                            stroke="rgba(255,255,255,0.28)"
                                            strokeWidth={1}
                                        />
                                        <Tooltip
                                            content={({ active, payload, label }) => {
                                                if (!active || !payload?.length) return null;
                                                const row = payload[0]?.payload as MonthlyFlowPoint;
                                                const isFlowPos = (row.netFlowUsdM ?? 0) > 0;
                                                const isFlowNeg = (row.netFlowUsdM ?? 0) < 0;
                                                return (
                                                    <div className="rounded-xl bg-slate-950/95 border border-white/15 p-3.5 shadow-xl text-xs max-w-xs">
                                                        <div className="flex items-center justify-between gap-3 font-bold text-white mb-2 pb-1.5 border-b border-white/10">
                                                            <span>{selectedAsset.symbol} · {label}</span>
                                                            {row.tradingDays > 0 && (
                                                                <span className="text-[10px] text-slate-400 font-normal">
                                                                    {row.tradingDays}거래일 집계
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="space-y-1.5 font-mono">
                                                            <div
                                                                className={`flex justify-between gap-4 font-bold ${
                                                                    row.netFlowUsdM == null
                                                                        ? 'text-slate-400'
                                                                        : isFlowPos
                                                                            ? 'text-emerald-400'
                                                                            : isFlowNeg
                                                                                ? 'text-rose-400'
                                                                                : 'text-slate-300'
                                                                }`}
                                                            >
                                                                <span>월별 ETF 순유출입:</span>
                                                                <span>
                                                                    {row.netFlowUsdM != null
                                                                        ? formatFlowUsdM(row.netFlowUsdM)
                                                                        : '데이터 없음'}
                                                                </span>
                                                            </div>
                                                            {row.ytdCumulativeFlowUsdM != null && (
                                                                <div className="flex justify-between gap-4 text-slate-300">
                                                                    <span>2026 누적 흐름(YTD):</span>
                                                                    <span>{formatFlowUsdM(row.ytdCumulativeFlowUsdM)}</span>
                                                                </div>
                                                            )}
                                                            {row.monthlyPrice != null && (
                                                                <div className="flex justify-between gap-4 text-[#6CABDD] font-bold pt-1 mt-1 border-t border-white/10">
                                                                    <span>월별 가격 (USD):</span>
                                                                    <span>{formatPrice(row.monthlyPrice)}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            }}
                                        />
                                        <Legend
                                            wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                                            formatter={(value) => {
                                                if (value === 'netFlowUsdM') return '월별 현물 ETF 순유출입 (Farside 실데이터)';
                                                if (value === 'monthlyPrice') return '월별 실제 가격 (USD)';
                                                return value;
                                            }}
                                        />
                                        <Bar
                                            yAxisId="flow"
                                            dataKey="netFlowUsdM"
                                            name="netFlowUsdM"
                                            barSize={26}
                                            isAnimationActive={false}
                                            label={(props: any) => {
                                                if (isFlowHovered) return null;
                                                const { x, y, width, height, value } = props;
                                                if (value == null || x == null || y == null || width == null || height == null) {
                                                    return null;
                                                }
                                                const isPos = value >= 0;
                                                const centerX = x + width / 2;
                                                const topY = height >= 0 ? y : y + height;
                                                const bottomY = height >= 0 ? y + height : y;
                                                const anchorY = isPos ? topY - 11 : bottomY + 13;
                                                const color = isPos ? '#34D399' : '#FB7185';
                                                const borderColor = isPos
                                                    ? 'rgba(52, 211, 153, 0.35)'
                                                    : 'rgba(251, 113, 133, 0.35)';
                                                const text = formatFlowUsdM(value, true);

                                                return (
                                                    <g transform={`translate(${centerX}, ${anchorY})`} style={{ pointerEvents: 'none' }}>
                                                        <rect
                                                            x={-24}
                                                            y={-8}
                                                            width={48}
                                                            height={15}
                                                            rx={4}
                                                            fill="rgba(15, 23, 42, 0.90)"
                                                            stroke={borderColor}
                                                            strokeWidth={0.8}
                                                        />
                                                        <text
                                                            x={0}
                                                            y={2.5}
                                                            textAnchor="middle"
                                                            fill={color}
                                                            fontSize={8.5}
                                                            fontWeight={700}
                                                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                                        >
                                                            {text}
                                                        </text>
                                                    </g>
                                                );
                                            }}
                                        >
                                            {selectedAsset.monthlyFlowSeries.map((entry, idx) => (
                                                <Cell
                                                    key={`flow-cell-${idx}`}
                                                    fill={
                                                        entry.netFlowUsdM == null
                                                            ? 'transparent'
                                                            : entry.netFlowUsdM >= 0
                                                                ? 'rgba(52, 211, 153, 0.72)'
                                                                : 'rgba(251, 113, 133, 0.72)'
                                                    }
                                                />
                                            ))}
                                        </Bar>
                                        <Line
                                            yAxisId="price"
                                            type="monotone"
                                            dataKey="monthlyPrice"
                                            name="monthlyPrice"
                                            stroke={MAN_CITY_SKY}
                                            strokeWidth={2.6}
                                            dot={{ r: 3.5, fill: MAN_CITY_SKY, stroke: '#0F172A', strokeWidth: 1.2 }}
                                            activeDot={{ r: 5.5, fill: MAN_CITY_SKY, stroke: '#FFFFFF', strokeWidth: 1.5 }}
                                            connectNulls
                                            isAnimationActive={false}
                                        />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        {/* Right Panel (4 cols): Switchable between [Quarterly 13F + Q4 Fan] and [4-Coin Metric A vs B Compare] */}
                        <div className="lg:col-span-4 rounded-xl bg-white/5 border border-white/10 p-5 flex flex-col justify-between">
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-3">
                                    <div className="inline-flex rounded-lg bg-slate-950/70 p-0.5 border border-white/10 text-[11px] w-full">
                                        <button
                                            type="button"
                                            onClick={() => setRightPanelTab('quarterly13f')}
                                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md font-semibold transition-colors ${
                                                rightPanelTab === 'quarterly13f'
                                                    ? 'bg-[#6CABDD] text-slate-950'
                                                    : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            <CalendarClock size={12} />
                                            <span>분기 13F (지표 B)</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setRightPanelTab('compare')}
                                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md font-semibold transition-colors ${
                                                rightPanelTab === 'compare'
                                                    ? 'bg-[#6CABDD] text-slate-950'
                                                    : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            <Layers size={12} />
                                            <span>4코인 비교</span>
                                        </button>
                                    </div>
                                </div>

                                {rightPanelTab === 'quarterly13f' ? (
                                    <>
                                        <div className="mb-3">
                                            <h5 className="text-sm font-bold text-white">
                                                {selectedAsset.symbol} 분기별 기관 확정 보유량 + Q4 시나리오
                                            </h5>
                                            <p className="text-[11px] text-slate-400 mt-0.5">
                                                13F 공시 시점(Q1~Q3)만 확정선으로 표시하고, 미공시 Q4만 부채꼴 시나리오(낮은~높은)로 분리합니다.
                                            </p>
                                        </div>

                                        <div className="h-[295px] w-full">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <ComposedChart
                                                    data={quarterlyChartData}
                                                    margin={{ top: 34, right: 20, left: -4, bottom: 6 }}
                                                    onMouseMove={(state: any) => {
                                                        setIsQuarterlyHovered(Boolean(state?.isTooltipActive));
                                                    }}
                                                    onMouseLeave={() => setIsQuarterlyHovered(false)}
                                                >
                                                    <defs>
                                                        <linearGradient id={`qband-${selectedAsset.id}`} x1="0" y1="0" x2="0" y2="1">
                                                            <stop offset="0%" stopColor={selectedAsset.color} stopOpacity={0.35} />
                                                            <stop offset="100%" stopColor={selectedAsset.color} stopOpacity={0.08} />
                                                        </linearGradient>
                                                    </defs>
                                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                                                    <ReferenceArea
                                                        x1="26 Q3 (13F)"
                                                        x2="26 Q4 현재"
                                                        fill="rgba(251, 191, 36, 0.08)"
                                                        stroke="none"
                                                    />
                                                    <ReferenceLine
                                                        x="26 Q3 (13F)"
                                                        stroke="rgba(251, 191, 36, 0.5)"
                                                        strokeDasharray="3 3"
                                                    />
                                                    <XAxis
                                                        dataKey="period"
                                                        interval={0}
                                                        padding={{ left: 16, right: 16 }}
                                                        tick={{ fill: '#CBD5E1', fontSize: 10.5 }}
                                                        axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                                                        tickLine={false}
                                                    />
                                                    <YAxis
                                                        domain={quarterlyDomain}
                                                        tick={{ fill: '#94A3B8', fontSize: 10.5 }}
                                                        axisLine={false}
                                                        tickLine={false}
                                                        tickFormatter={(v) => formatCompactCoins(v)}
                                                        width={56}
                                                    />
                                                    <Tooltip
                                                        content={({ active, payload }) => {
                                                            if (!active || !payload?.length) return null;
                                                            const row = payload[0]?.payload as Quarterly13fPoint & {
                                                                qoqDeltaCoins: number | null;
                                                                qoqDeltaPct: number | null;
                                                            };
                                                            const isPos = (row.qoqDeltaCoins ?? 0) > 0;
                                                            const isNeg = (row.qoqDeltaCoins ?? 0) < 0;
                                                            return (
                                                                <div className="rounded-xl bg-slate-950/95 border border-white/15 p-3 shadow-xl text-xs max-w-[260px]">
                                                                    <div className="flex items-center justify-between gap-2 font-bold text-white mb-1.5 pb-1 border-b border-white/10">
                                                                        <span>{row.period} ({row.dateLabel})</span>
                                                                    </div>
                                                                    <div className="space-y-1 font-mono">
                                                                        {row.isQ4Scenario && row.maxHoldings != null && (
                                                                            <div className="flex justify-between gap-3 text-amber-300">
                                                                                <span>높은 시나리오:</span>
                                                                                <span>{formatFullCoins(row.maxHoldings)}</span>
                                                                            </div>
                                                                        )}
                                                                        <div className="flex justify-between gap-3 text-[#9FD0F5] font-bold">
                                                                            <span>{row.isQ4Scenario ? '기준 추정치:' : '공시 확정치:'}</span>
                                                                            <span>{formatFullCoins(row.reportedHoldings)}</span>
                                                                        </div>
                                                                        {row.isQ4Scenario && row.minHoldings != null && (
                                                                            <div className="flex justify-between gap-3 text-emerald-300">
                                                                                <span>낮은 시나리오:</span>
                                                                                <span>{formatFullCoins(row.minHoldings)}</span>
                                                                            </div>
                                                                        )}
                                                                        {row.qoqDeltaCoins != null && row.qoqDeltaPct != null && (
                                                                            <div
                                                                                className={`flex justify-between gap-3 pt-1 mt-1 border-t border-white/10 font-bold ${
                                                                                    isPos ? 'text-emerald-400' : isNeg ? 'text-rose-400' : 'text-slate-300'
                                                                                }`}
                                                                            >
                                                                                <span>전분기 대비:</span>
                                                                                <span>
                                                                                    {formatSignedCompactCoins(row.qoqDeltaCoins)} ({row.qoqDeltaPct > 0 ? '+' : ''}
                                                                                    {row.qoqDeltaPct.toFixed(1)}%)
                                                                                </span>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    <div className="mt-1.5 pt-1 border-t border-white/10 text-[10.5px] text-slate-400 leading-snug">
                                                                        {row.event}
                                                                    </div>
                                                                </div>
                                                            );
                                                        }}
                                                    />
                                                    <Area
                                                        type="monotone"
                                                        dataKey="bandBase"
                                                        stackId="qband"
                                                        stroke="none"
                                                        fill="transparent"
                                                        legendType="none"
                                                        tooltipType="none"
                                                        isAnimationActive={false}
                                                    />
                                                    <Area
                                                        type="monotone"
                                                        dataKey="bandSpread"
                                                        stackId="qband"
                                                        stroke="none"
                                                        fill={`url(#qband-${selectedAsset.id})`}
                                                        legendType="none"
                                                        tooltipType="none"
                                                        isAnimationActive={false}
                                                    />
                                                    <Line
                                                        type="monotone"
                                                        dataKey="maxHoldings"
                                                        stroke="#FBBF24"
                                                        strokeWidth={1.75}
                                                        strokeDasharray="4 4"
                                                        dot={(dp: any) =>
                                                            dp.payload?.isQ4Scenario && dp.cx != null && dp.cy != null ? (
                                                                <circle key={`qmax-${dp.index}`} cx={dp.cx} cy={dp.cy} r={3.5} fill="#FBBF24" />
                                                            ) : (
                                                                <g key={`qmax-e-${dp.index}`} />
                                                            )
                                                        }
                                                        isAnimationActive={false}
                                                    />
                                                    <Line
                                                        type="monotone"
                                                        dataKey="reportedHoldings"
                                                        stroke={selectedAsset.color}
                                                        strokeWidth={3}
                                                        dot={{ r: 4.5, fill: selectedAsset.color, stroke: '#0F172A', strokeWidth: 1.5 }}
                                                        isAnimationActive={false}
                                                    />
                                                    <Line
                                                        type="monotone"
                                                        dataKey="minHoldings"
                                                        stroke="#34D399"
                                                        strokeWidth={1.75}
                                                        strokeDasharray="4 4"
                                                        dot={(dp: any) =>
                                                            dp.payload?.isQ4Scenario && dp.cx != null && dp.cy != null ? (
                                                                <circle key={`qmin-${dp.index}`} cx={dp.cx} cy={dp.cy} r={3.5} fill="#34D399" />
                                                            ) : (
                                                                <g key={`qmin-e-${dp.index}`} />
                                                            )
                                                        }
                                                        isAnimationActive={false}
                                                    />
                                                    <Line
                                                        type="monotone"
                                                        dataKey="labelAnchor"
                                                        stroke="none"
                                                        dot={false}
                                                        activeDot={false}
                                                        legendType="none"
                                                        tooltipType="none"
                                                        isAnimationActive={false}
                                                        label={(props: any) => {
                                                            if (isQuarterlyHovered) return null;
                                                            const { x, y, index } = props;
                                                            if (x == null || y == null || index == null) return null;
                                                            const row = quarterlyChartData[index];
                                                            if (!row) return null;
                                                            if (row.qoqDeltaCoins == null || row.qoqDeltaPct == null) {
                                                                return (
                                                                    <g transform={`translate(${x}, ${y - 14})`} style={{ pointerEvents: 'none' }}>
                                                                        <text x={0} y={0} textAnchor="middle" fill="#94A3B8" fontSize={9.5} fontWeight={600}>
                                                                            Q1 기준
                                                                        </text>
                                                                    </g>
                                                                );
                                                            }
                                                            const isPos = row.qoqDeltaCoins > 0;
                                                            const isNeg = row.qoqDeltaCoins < 0;
                                                            const color = isPos ? '#34D399' : isNeg ? '#FB7185' : '#94A3B8';
                                                            const borderColor = isPos
                                                                ? 'rgba(52, 211, 153, 0.35)'
                                                                : isNeg
                                                                    ? 'rgba(251, 113, 133, 0.35)'
                                                                    : 'rgba(148, 163, 184, 0.25)';
                                                            return (
                                                                <g transform={`translate(${x}, ${y - 24})`} style={{ pointerEvents: 'none' }}>
                                                                    <rect
                                                                        x={-26}
                                                                        y={-12}
                                                                        width={52}
                                                                        height={23}
                                                                        rx={5}
                                                                        fill="rgba(15, 23, 42, 0.90)"
                                                                        stroke={borderColor}
                                                                        strokeWidth={0.9}
                                                                    />
                                                                    <text
                                                                        x={0}
                                                                        y={-2}
                                                                        textAnchor="middle"
                                                                        fill={color}
                                                                        fontSize={9}
                                                                        fontWeight={700}
                                                                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                                                    >
                                                                        {formatSignedCompactCoins(row.qoqDeltaCoins)}
                                                                    </text>
                                                                    <text
                                                                        x={0}
                                                                        y={8}
                                                                        textAnchor="middle"
                                                                        fill={color}
                                                                        fontSize={8.5}
                                                                        fontWeight={600}
                                                                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                                                    >
                                                                        ({row.qoqDeltaPct > 0 ? '+' : ''}
                                                                        {row.qoqDeltaPct.toFixed(1)}%)
                                                                    </text>
                                                                </g>
                                                            );
                                                        }}
                                                    />
                                                </ComposedChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between gap-2 mb-2">
                                            <h5 className="text-sm font-bold text-white">지표 A vs 지표 B 비교</h5>
                                            <div className="inline-flex rounded-lg bg-slate-950/70 p-0.5 border border-white/10 text-[10.5px]">
                                                <button
                                                    type="button"
                                                    onClick={() => setCompareMode('supplyPct')}
                                                    className={`px-2 py-0.5 rounded font-semibold ${
                                                        compareMode === 'supplyPct'
                                                            ? 'bg-white/20 text-white'
                                                            : 'text-slate-400 hover:text-white'
                                                    }`}
                                                >
                                                    유통량 %
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setCompareMode('usd')}
                                                    className={`px-2 py-0.5 rounded font-semibold ${
                                                        compareMode === 'usd'
                                                            ? 'bg-white/20 text-white'
                                                            : 'text-slate-400 hover:text-white'
                                                    }`}
                                                >
                                                    평가액($B)
                                                </button>
                                            </div>
                                        </div>
                                        <p className="text-[11px] text-slate-400 mb-3">
                                            ETF·펀드 전체(지표 A)와 기관 운용 추정 기준(지표 B)을 나란히 비교합니다.
                                        </p>

                                        <div className="h-[295px] w-full">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <BarChart
                                                    data={comparisonChartData}
                                                    margin={{ top: 8, right: 8, left: -10, bottom: 5 }}
                                                >
                                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                                                    <XAxis
                                                        dataKey="symbol"
                                                        tick={{ fill: '#E2E8F0', fontSize: 12, fontWeight: 600 }}
                                                        axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                                                        tickLine={false}
                                                    />
                                                    <YAxis
                                                        tick={{ fill: '#94A3B8', fontSize: 10.5 }}
                                                        axisLine={false}
                                                        tickLine={false}
                                                        tickFormatter={(v) => (compareMode === 'supplyPct' ? `${v}%` : `$${v}B`)}
                                                    />
                                                    <Tooltip
                                                        contentStyle={{
                                                            backgroundColor: 'rgba(2, 6, 23, 0.95)',
                                                            border: '1px solid rgba(255,255,255,0.15)',
                                                            borderRadius: '10px',
                                                            fontSize: '11.5px'
                                                        }}
                                                        formatter={(value: any, name: any) => {
                                                            const map: Record<string, string> = {
                                                                metricA: '지표 A (ETF·펀드 전체)',
                                                                metricBMin: '지표 B (낮은 시나리오)',
                                                                metricBBase: '지표 B (기준 추정)',
                                                                metricBMax: '지표 B (높은 시나리오)'
                                                            };
                                                            const formatted = compareMode === 'supplyPct' ? `${value}%` : `$${value}B`;
                                                            return [formatted, map[String(name)] || String(name)];
                                                        }}
                                                    />
                                                    <Legend
                                                        wrapperStyle={{ fontSize: '10.5px' }}
                                                        formatter={(v) => {
                                                            if (v === 'metricA') return '지표 A(ETF전체)';
                                                            if (v === 'metricBBase') return '지표 B(기관기준)';
                                                            if (v === 'metricBMax') return '지표 B(기관상단)';
                                                            return v;
                                                        }}
                                                    />
                                                    <Bar dataKey="metricA" fill={MAN_CITY_SKY} radius={[4, 4, 0, 0]} />
                                                    <Bar dataKey="metricBBase" fill="#34D399" radius={[4, 4, 0, 0]} />
                                                    <Bar dataKey="metricBMax" fill="#FBBF24" radius={[4, 4, 0, 0]} />
                                                </BarChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="mt-3 pt-3 border-t border-white/10 text-[11px] text-slate-400">
                                <span className="font-semibold text-slate-200">{selectedAsset.symbol} 상품 구조:</span>{' '}
                                {selectedAsset.etfStatus}
                            </div>
                        </div>
                    </div>

                    {/* 4. Official Source Ledger (Strict Metric A / Metric B Separation + Priority Order) */}
                    <div className="rounded-xl bg-white/5 border border-white/10 p-5">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                            <div>
                                <h5 className="text-sm font-bold text-white">
                                    {selectedAsset.name} ({selectedAsset.symbol}) 공식 출처 분리 원장 (지표 A / 지표 B)
                                </h5>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    우선순위: ① 운용사 공식 보유량·주식수 → ② SEC EDGAR (13F·10-Q·8-K) → ③ 기업 공식 IR → ④ Farside 집계표 (교차확인)
                                </p>
                            </div>
                            <div className="text-xs font-mono px-3 py-1.5 rounded-lg bg-slate-950/60 border border-white/10 text-amber-300">
                                지표 B 기관 기준 합계: {formatFullCoins(selectedAsset.estimate.reportedHoldings)} {selectedAsset.symbol}
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="border-b border-white/10 text-slate-400">
                                        <th className="py-2.5 pr-3 font-semibold">지표 구분</th>
                                        <th className="py-2.5 pr-3 font-semibold">공시 / 산출 항목</th>
                                        <th className="py-2.5 pr-3 font-semibold text-right">수량 ({selectedAsset.symbol})</th>
                                        <th className="py-2.5 pr-3 font-semibold">기준일</th>
                                        <th className="py-2.5 pr-3 font-semibold">출처 우선순위</th>
                                        <th className="py-2.5 font-semibold">1차 공식 출처</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {selectedAsset.adjustments.map((item, idx) => {
                                        const isMetricA = item.metricLayer === 'A';
                                        return (
                                            <tr
                                                key={idx}
                                                className={`hover:bg-white/5 transition-colors ${isMetricA ? 'bg-[#6CABDD]/5' : ''}`}
                                            >
                                                <td className="py-3 pr-3 whitespace-nowrap">
                                                    <span
                                                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                                            isMetricA
                                                                ? 'bg-[#6CABDD]/20 text-[#9FD0F5] border border-[#6CABDD]/35'
                                                                : 'bg-amber-500/15 text-amber-300 border border-amber-400/25'
                                                        }`}
                                                    >
                                                        {item.category}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <div className="font-medium text-slate-100">{item.label}</div>
                                                    <div className="text-[11px] text-slate-400 mt-0.5">{item.note}</div>
                                                </td>
                                                <td
                                                    className={`py-3 pr-3 text-right font-mono font-bold whitespace-nowrap ${
                                                        isMetricA ? 'text-[#9FD0F5]' : 'text-emerald-300'
                                                    }`}
                                                >
                                                    {isMetricA ? `(별도) ${formatFullCoins(item.deltaCoins)}` : formatFullCoins(item.deltaCoins, true)}
                                                </td>
                                                <td className="py-3 pr-3 font-mono text-slate-300 whitespace-nowrap">
                                                    {item.asOf}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-300 whitespace-nowrap">
                                                    {item.sourcePriority}
                                                </td>
                                                <td className="py-3 whitespace-nowrap">
                                                    <a
                                                        href={item.sourceUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 text-[#9FD0F5] hover:text-white underline underline-offset-2"
                                                    >
                                                        <span>{item.sourceName}</span>
                                                        <ExternalLink size={11} />
                                                    </a>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Methodology & Caveats Footnote */}
                    <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 flex items-start gap-3 text-xs text-slate-400 leading-relaxed">
                        <Info size={16} className="text-[#9FD0F5] shrink-0 mt-0.5" />
                        <div>
                            <span className="font-semibold text-slate-200">산출 원칙 및 공시 일정:</span> {data.methodology}. 차기{' '}
                            <span className="text-amber-300 font-semibold">
                                Q4 2026(12/31 기준) SEC Form 13F 법정 마감일은 {data.next13fDeadline || '2027-02-16'}(화)
                            </span>
                            입니다(2/14 일요일 + 2/15 Presidents&apos; Day 연방공휴일 순연). 온체인 잔고는 거래소 고객 자산·커스터디 혼재 및 ZEC 보호 주소(Shielded Pool) 비공개 특성상 총량 추정에 사용하지 않았습니다.
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
};
