import React from 'react';
import { MarketIndicesDashboard } from './MarketIndicesDashboard';

export const Resources: React.FC = () => {
    return (
        <div>
            <MarketIndicesDashboard
                market="resources"
                title="Commodities & Natural Resources"
                comparisonIds={['gold', 'silver', 'copper', 'platinum', 'palladium', 'wti']}
                comparisonTitle="Commodities & Resources Performance Comparison (%)"
            />
        </div>
    );
};
