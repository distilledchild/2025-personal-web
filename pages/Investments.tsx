import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TrendingUp, DollarSign, Coins } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StockMarketKor } from './investments/StockMarketKor';
import { StockMarketUs } from './investments/StockMarketUs';
import { Metalfolio } from './investments/Metalfolio';
import { fetchMemberRole, getStoredUserProfile, subscribeToUserProfileChanges } from '../utils/auth';

type InvestmentTab = 'stock-market-kor' | 'stock-market-us' | 'metalfolio';

export const Investments: React.FC = () => {
    const { tab } = useParams<{ tab?: string }>();
    const navigate = useNavigate();
    const [isAdmin, setIsAdmin] = useState(false);
    const [authLoading, setAuthLoading] = useState(true);

    useEffect(() => {
        const checkAuth = async () => {
            setAuthLoading(true);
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
            setAuthLoading(false);
        };

        checkAuth();
        const unsubscribe = subscribeToUserProfileChanges(checkAuth);

        return () => {
            unsubscribe();
        };
    }, []);

    useEffect(() => {
        if (!authLoading && !isAdmin) {
            navigate('/', { replace: true });
        }
    }, [authLoading, isAdmin, navigate]);

    const activeTab: InvestmentTab =
        tab === 'stock-market-kor' || tab === 'stock-market-us' || tab === 'metalfolio'
            ? tab
            : 'stock-market-kor';

    const handleTabChange = (newTab: string) => {
        navigate(`/investments/${newTab}`);
    };

    if (authLoading) {
        return (
            <div className="flex flex-col h-screen bg-white items-center justify-center">
                <p className="text-slate-500">Loading...</p>
            </div>
        );
    }

    if (!isAdmin) {
        return null;
    }

    return (
        <div className="flex flex-col h-screen bg-white overflow-hidden">
            <PageHeader
                title="Money"
                tabs={[
                    { id: 'stock-market-kor', label: 'Stock Market (Kor)', icon: TrendingUp },
                    { id: 'stock-market-us', label: 'Stock Market (US)', icon: DollarSign },
                    { id: 'metalfolio', label: 'Metalfolio', icon: Coins }
                ]}
                activeTab={activeTab}
                onTabChange={handleTabChange}
                activeColor="border-[#6CABDD] text-[#6CABDD]"
            />

            {/* Scrollable Content Area */}
            <div className="flex-1 overflow-y-auto scrollbar-hide px-6 pb-20">
                <div className="max-w-7xl mx-auto">
                    {activeTab === 'stock-market-kor' && <StockMarketKor />}
                    {activeTab === 'stock-market-us' && <StockMarketUs />}
                    {activeTab === 'metalfolio' && <Metalfolio />}
                </div>
            </div>
        </div>
    );
};
