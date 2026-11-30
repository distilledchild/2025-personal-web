import React from 'react';
import { TrendingUp } from 'lucide-react';

export const StockMarketKor: React.FC = () => {
    return (
        <div className="py-8">
            <div className="bg-slate-50 rounded-2xl border border-slate-100 p-10 text-center">
                <div className="w-12 h-12 rounded-xl bg-[#6CABDD]/15 text-[#6CABDD] flex items-center justify-center mx-auto mb-4">
                    <TrendingUp size={24} />
                </div>
                <h3 className="text-2xl font-bold text-slate-900 mb-2">Stock Market (Kor)</h3>
                <p className="text-slate-500">Korean stock market notes and portfolio overview coming soon.</p>
            </div>
        </div>
    );
};
