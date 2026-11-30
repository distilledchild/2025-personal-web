import React from 'react';
import { MarketIndicesDashboard } from './MarketIndicesDashboard';
import { AdminTradingDesk } from './AdminTradingDesk';

interface StockMarketUsProps {
    isAdmin: boolean;
}

export const StockMarketUs: React.FC<StockMarketUsProps> = ({ isAdmin }) => {
    return (
        <div>
            <MarketIndicesDashboard
                market="us"
                title="US Stock Market"
                comparisonIds={['sp500', 'nasdaq', 'dow', 'russell2000']}
                comparisonTitle="Major US Indices Performance Comparison (%)"
            />
            {isAdmin && <AdminTradingDesk market="us" />}
        </div>
    );
};
