import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TrendingUp, DollarSign, Layers, Coins } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StockMarketKor } from './investments/StockMarketKor';
import { StockMarketUs } from './investments/StockMarketUs';
import { Resources } from './investments/Resources';
import { Crypto } from './investments/Crypto';
import { fetchMemberRole, getStoredUserProfile, subscribeToUserProfileChanges } from '../utils/auth';

type InvestmentTab = 'stock-market-kor' | 'stock-market-us' | 'resources' | 'crypto';

export const Investments: React.FC = () => {
    const { tab } = useParams<{ tab?: string }>();
    const navigate = useNavigate();
    const [isAdmin, setIsAdmin] = useState(false);
    const [isAuthLoading, setIsAuthLoading] = useState(true);

    useEffect(() => {
        if (tab === 'metalfolio') {
            navigate('/investments/resources', { replace: true });
        }
    }, [tab, navigate]);

    useEffect(() => {
        const checkAuth = async () => {
            setIsAuthLoading(true);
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
            setIsAuthLoading(false);
        };

        checkAuth();
        const unsubscribe = subscribeToUserProfileChanges(checkAuth);

        return () => {
            unsubscribe();
        };
    }, []);

    useEffect(() => {
        if (!isAuthLoading && tab === 'crypto' && !isAdmin) {
            navigate('/investments/stock-market-kor', { replace: true });
        }
    }, [isAuthLoading, isAdmin, navigate, tab]);

    const activeTab: InvestmentTab =
        tab === 'crypto' && !isAdmin
            ? 'stock-market-kor'
            : tab === 'stock-market-kor' || tab === 'stock-market-us' || tab === 'resources' || tab === 'crypto'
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
                    { id: 'resources', label: 'Resources', icon: Layers },
                    ...(isAdmin ? [{ id: 'crypto', label: 'Crypto', icon: Coins }] : [])
                ]}
                activeTab={activeTab}
                onTabChange={handleTabChange}
                activeColor="border-[#6CABDD] text-[#6CABDD]"
            />

            {/* Scrollable Content Area */}
            <div className="flex-1 overflow-y-auto scrollbar-hide px-6 pb-20">
                <div className="max-w-7xl mx-auto">
                    {activeTab === 'stock-market-kor' && !(tab === 'crypto' && isAuthLoading) && <StockMarketKor isAdmin={isAdmin} />}
                    {activeTab === 'stock-market-us' && <StockMarketUs isAdmin={isAdmin} />}
                    {activeTab === 'resources' && <Resources />}
                    {isAdmin && activeTab === 'crypto' && <Crypto />}
                </div>
            </div>
        </div>
    );
};
