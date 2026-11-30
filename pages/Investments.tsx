import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TrendingUp, DollarSign, Layers } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StockMarketKor } from './investments/StockMarketKor';
import { StockMarketUs } from './investments/StockMarketUs';
import { Resources } from './investments/Resources';
import { fetchMemberRole, getStoredUserProfile, subscribeToUserProfileChanges } from '../utils/auth';

type InvestmentTab = 'stock-market-kor' | 'stock-market-us' | 'resources';

export const Investments: React.FC = () => {
    const { tab } = useParams<{ tab?: string }>();
    const navigate = useNavigate();
    const [isAdmin, setIsAdmin] = useState(false);

    useEffect(() => {
        if (tab === 'metalfolio') {
            navigate('/investments/resources', { replace: true });
        }
    }, [tab, navigate]);

    useEffect(() => {
        const checkAuth = async () => {
            const storedUser = getStoredUserProfile<any>();
            if (storedUser?.email) {
                try {
                    const data = await fetchMemberRole(storedUser.email);
                    setIsAdmin(String(data.role || '').toUpperCase() === 'ADMIN');
                } catch (err) {
                    console.error('Failed to check admin authorization:', err);
                    setIsAdmin(false);
                }
            } else {
                setIsAdmin(false);
            }
        };

        checkAuth();
        const unsubscribe = subscribeToUserProfileChanges(checkAuth);

        return () => {
            unsubscribe();
        };
    }, []);

    const activeTab: InvestmentTab =
        tab === 'stock-market-kor' || tab === 'stock-market-us' || tab === 'resources'
            ? tab
            : 'stock-market-kor';

    const handleTabChange = (newTab: string) => {
        navigate(`/investments/${newTab}`);
    };

    return (
        <div className="flex flex-col h-screen bg-white overflow-hidden">
            <PageHeader
                title="Money"
                tabs={[
                    { id: 'stock-market-kor', label: 'Stock Market (Kor)', icon: TrendingUp },
                    { id: 'stock-market-us', label: 'Stock Market (US)', icon: DollarSign },
                    { id: 'resources', label: 'Resources', icon: Layers }
                ]}
                activeTab={activeTab}
                onTabChange={handleTabChange}
                activeColor="border-[#6CABDD] text-[#6CABDD]"
            />

            {/* Scrollable Content Area */}
            <div className="flex-1 overflow-y-auto scrollbar-hide px-6 pb-20">
                <div className="max-w-7xl mx-auto">
                    {activeTab === 'stock-market-kor' && <StockMarketKor isAdmin={isAdmin} />}
                    {activeTab === 'stock-market-us' && <StockMarketUs isAdmin={isAdmin} />}
                    {activeTab === 'resources' && <Resources />}
                </div>
            </div>
        </div>
    );
};
