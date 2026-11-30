import React from 'react';
import { MarketIndicesDashboard } from './MarketIndicesDashboard';
import { AdminTradingDesk } from './AdminTradingDesk';

interface StockMarketKorProps {
    isAdmin: boolean;
}

export const StockMarketKor: React.FC<StockMarketKorProps> = ({ isAdmin }) => {
    return (
        <div>
            <MarketIndicesDashboard
                market="kor"
                title="Korea Stock Market"
                comparisonIds={['kospi', 'kosdaq']}
                comparisonTitle="KOSPI vs KOSDAQ Performance Comparison (%)"
            />
            {isAdmin && <AdminTradingDesk market="kor" />}
        </div>
    );
};
