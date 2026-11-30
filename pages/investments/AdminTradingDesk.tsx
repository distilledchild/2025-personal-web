import React, { useState } from 'react';
import { ShieldCheck, PlugZap, Lock, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { MarketType } from './MarketIndicesDashboard';

interface AdminTradingDeskProps {
    market: Exclude<MarketType, 'resources'>;
}

export const AdminTradingDesk: React.FC<AdminTradingDeskProps> = ({ market }) => {
    const isKor = market === 'kor';
    const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
    const [orderType, setOrderType] = useState<'LIMIT' | 'MARKET'>('LIMIT');
    const [symbol, setSymbol] = useState(isKor ? '005930' : 'SPY');
    const [quantity, setQuantity] = useState('1');
    const [price, setPrice] = useState('');

    return (
        <div className="mt-8 rounded-2xl border border-[#6CABDD]/40 bg-gradient-to-br from-slate-900 via-[#13223D] to-slate-900 text-white p-6 md:p-8 shadow-lg">
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#6CABDD]/20 border border-[#6CABDD]/40 text-[#9FD0F5] text-xs font-bold mb-2">
                        <ShieldCheck size={14} />
                        <span>ADMIN ONLY · API TRADING DESK</span>
                    </div>
                    <h4 className="text-xl font-bold text-white">
                        {isKor ? 'Korea Stock API Trading Workspace' : 'US Stock API Trading Workspace'}
                    </h4>
                    <p className="text-sm text-slate-300 mt-1">
                        {isKor
                            ? 'Connect a Korean brokerage Open API (e.g., KIS / Kiwoom) to view balances and execute domestic equity orders.'
                            : 'Connect a brokerage API (KIS Overseas / Alpaca / IBKR) to view positions and execute orders.'}
                    </p>
                </div>

                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-semibold shrink-0">
                    <PlugZap size={15} />
                    <span>Broker API Not Connected</span>
                </div>
            </div>

            {/* Account Summary + Order Ticket Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
                {/* Left: Account & Positions Placeholder */}
                <div className="lg:col-span-7 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                            <div className="text-xs text-slate-400">Buying Power</div>
                            <div className="text-lg font-bold text-slate-200 mt-1">—</div>
                        </div>
                        <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                            <div className="text-xs text-slate-400">Total Equity</div>
                            <div className="text-lg font-bold text-slate-200 mt-1">—</div>
                        </div>
                        <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                            <div className="text-xs text-slate-400">Day&apos;s P&amp;L</div>
                            <div className="text-lg font-bold text-slate-200 mt-1">—</div>
                        </div>
                    </div>

                    <div className="rounded-xl bg-white/5 border border-white/10 p-5">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-sm font-semibold text-slate-200">
                                Open Positions &amp; Pending Orders
                            </span>
                            <span className="text-xs text-slate-400">API Ready</span>
                        </div>
                        <div className="py-8 text-center text-sm text-slate-400 border border-dashed border-white/15 rounded-lg">
                            {isKor
                                ? 'Configure KIS / broker API credentials (App Key, App Secret, Account No.) on the backend server to load live KR holdings and executions.'
                                : 'Configure broker API credentials on the backend server to load live holdings and order history.'}
                        </div>
                    </div>
                </div>

                {/* Right: Order Ticket Shell */}
                <div className="lg:col-span-5 rounded-xl bg-white/5 border border-white/10 p-5 flex flex-col justify-between">
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/60">
                            <button
                                type="button"
                                onClick={() => setSide('BUY')}
                                className={`py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-1 transition-all ${
                                    side === 'BUY'
                                        ? 'bg-emerald-500 text-white shadow-sm'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                <ArrowUpRight size={16} />
                                <span>Buy</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSide('SELL')}
                                className={`py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-1 transition-all ${
                                    side === 'SELL'
                                        ? 'bg-rose-500 text-white shadow-sm'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                <ArrowDownRight size={16} />
                                <span>Sell</span>
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">
                                    {isKor ? 'Stock Code / Ticker' : 'Ticker Symbol'}
                                </label>
                                <input
                                    type="text"
                                    value={symbol}
                                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                                    placeholder={isKor ? '005930' : 'NVDA'}
                                    className="w-full rounded-lg bg-slate-950/60 border border-white/15 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#6CABDD]"
                                />
                            </div>
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">Order Type</label>
                                <select
                                    value={orderType}
                                    onChange={(e) => setOrderType(e.target.value as 'LIMIT' | 'MARKET')}
                                    className="w-full rounded-lg bg-slate-950/60 border border-white/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#6CABDD]"
                                >
                                    <option value="LIMIT">Limit</option>
                                    <option value="MARKET">Market</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">Quantity (Shares)</label>
                                <input
                                    type="number"
                                    min="1"
                                    value={quantity}
                                    onChange={(e) => setQuantity(e.target.value)}
                                    className="w-full rounded-lg bg-slate-950/60 border border-white/15 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#6CABDD]"
                                />
                            </div>
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">
                                    {isKor ? 'Limit Price (KRW)' : 'Limit Price (USD)'}
                                </label>
                                <input
                                    type="number"
                                    value={price}
                                    onChange={(e) => setPrice(e.target.value)}
                                    disabled={orderType === 'MARKET'}
                                    placeholder={orderType === 'MARKET' ? 'Market' : (isKor ? '70000' : '0.00')}
                                    className="w-full rounded-lg bg-slate-950/60 border border-white/15 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#6CABDD] disabled:opacity-40"
                                />
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled
                        className="mt-5 w-full py-2.5 rounded-xl bg-white/10 border border-white/15 text-slate-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                        <Lock size={15} />
                        <span>Connect Broker API to Enable Orders</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
